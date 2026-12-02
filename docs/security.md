# Security

What can go wrong for a small web radio and how each risk is handled. If you change anything
listed here, update this file, [CLAUDE.md](../CLAUDE.md) and the tests.

## Threats and defenses

| Risk                                          | Defense                                                                                                                                                                                                                                                                | Where                                                                               |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Letter ("cartinha") spam/flood                | one letter per nick and per connection every 5 min (countdown on the site), 3 requests per IP every 10 min, 20 per IP per day, same song blocked for 6 h, honeypot field, links forbidden in song and message                                                          | `lib/rate-limit.ts`, `modules/letters/service.ts`, `packages/shared/src/schemas.ts` |
| Request floods                                | 600 req/min per IP (high on purpose: Brazilian CGNAT puts many homes behind one IP); SSE connection caps (20 per IP, 500 total; above that clients fall back to 15 s polling)                                                                                          | `app.ts`, `modules/now-playing/routes.ts`                                           |
| XSS through nick/message                      | Nick limited to an allow-list of characters; control and invisible characters stripped; React escapes output; `dangerouslySetInnerHTML` banned by the linter; CSP `script-src 'self'`                                                                                  | `packages/shared`, `biome.json`, `apps/web/vercel.json`                             |
| SQL injection                                 | Every query uses named parameters; no string concatenation                                                                                                                                                                                                             | `modules/*/repository.ts`                                                           |
| SSRF                                          | The API only calls the AzuraCast base URL from its configuration, never a user-supplied URL; no redirects followed; 5 s timeout; responses capped at 512 KB                                                                                                            | `lib/azuracast.ts`                                                                  |
| Malicious/unexpected AzuraCast data           | Responses validated with Zod; any non-http(s) URL (e.g. `javascript:`) is dropped                                                                                                                                                                                      | `lib/azuracast.ts`, `modules/now-playing/azuracast.ts`                              |
| Secret leaks                                  | Secrets only in `.env` files (git-ignored, `chmod 600`); the API refuses weak or example secrets; nothing sensitive in `VITE_*`; no production sourcemaps; non-secret config kept separately in the compose file                                                       | `env.ts`, `.gitignore`, `vite.config.ts`, `infra/docker-compose.yml`                |
| Admin abuse (terminal token)                  | 64-char token, constant-time comparison, rate limit, failed attempts logged; optional IP allow-list in Caddy                                                                                                                                                           | `lib/auth.ts`, `infra/caddy/Caddyfile`                                              |
| Backoffice account takeover                   | No passwords: login only through Discord (scope `identify`, state cookie checked on return); access only after an admin approves; Discord access token used once and never stored; disabling someone ends their sessions at once                                       | `modules/auth/*`                                                                    |
| Stolen session cookie                         | Random 256-bit token; only its SHA-256 hash in the database; `HttpOnly` + `Secure` + `SameSite=Strict` + `__Host-` prefix; expires after `SESSION_DAYS`; "sair" ends it, "sair de todos" ends them all; role and status re-checked on every request                    | `modules/auth/*`                                                                    |
| CSRF on the backoffice                        | `SameSite=Strict` session cookie, plus every change must come with an `Origin` from `CORS_ORIGINS` and a JSON body                                                                                                                                                     | `modules/auth/middleware.ts`, `modules/backoffice/routes.ts`                        |
| Privilege escalation                          | Roles checked on the server for every route (locutor: letters only); nobody can change their own access, so an admin can never lock the site out of admins; `BOOTSTRAP_ADMIN_DISCORD_IDS` recovers access                                                              | `modules/auth/service.ts`, `tests/backoffice.test.ts`                               |
| Development login reaching production         | `/auth/dev/login` exists only with `NODE_ENV=development` and `AUTH_DEV_LOGIN=true`; the API refuses to start in production with that flag                                                                                                                             | `env.ts`, `modules/auth/routes.ts`                                                  |
| Access-request flooding                       | Login limited to 30 per IP every 10 min; at most 50 pending requests kept (oldest dropped)                                                                                                                                                                             | `app.ts`, `modules/auth/service.ts`                                                 |
| Internal error disclosure                     | Global handler returns generic messages, never stack traces                                                                                                                                                                                                            | `lib/errors.ts`                                                                     |
| Clickjacking / MIME sniffing                  | `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`                                                                                                                                                                                                           | `apps/web/vercel.json`, `app.ts`                                                    |
| Open CORS                                     | Closed list in `CORS_ORIGINS`; in production only `https://` origins and never `*` (startup fails otherwise). Credentials are allowed only for these exact origins; public calls from the site never send cookies                                                      | `env.ts`, `app.ts`, `apps/web/src/api/client.ts`                                    |
| Oversized bodies / simple DoS                 | 4 KB for letters, 64 KB for admin routes and at Caddy                                                                                                                                                                                                                  | `modules/letters/routes.ts`, `infra/caddy/Caddyfile`                                |
| Discord abuse (`@everyone`, formatting, spam) | Only the API calls the webhook; `allowed_mentions: { parse: [] }`; markdown and mentions escaped; links forbidden; queued sends with timeouts; webhook URL format validated                                                                                            | `modules/letters/discord.ts`, `env.ts`                                              |
| Server compromise                             | SSH key-only, no root login, `AllowUsers tora`, fail2ban, firewall, unattended security upgrades                                                                                                                                                                       | `infra/scripts/setup-server.sh`                                                     |
| Exposed internal ports                        | API publishes no port; AzuraCast 8080/8443/2022/8000–8499 dropped from outside by the `RADIO_TORA` chain in `DOCKER-USER` (Docker bypasses ufw)                                                                                                                        | `infra/docker-compose.yml`, `setup-server.sh`                                       |
| Compromised container                         | Non-root user, read-only filesystem, all capabilities dropped, `no-new-privileges`, memory and PID limits                                                                                                                                                              | `infra/docker-compose.yml`, `apps/api/Dockerfile`                                   |
| Auto-deploy abused to access the VPS          | The CI key is `restrict` + forced command: it can only run `deploy.sh` (no shell, no forwarding, no other commands); the VPS identity is pinned in `VPS_KNOWN_HOSTS`; deploys only from `main` and only after CI passes; the private key exists only in GitHub secrets | `.github/workflows/ci.yml`, [deployment.md §10](deployment.md#10-automatic-deploys) |
| Code exfiltration from the VPS                | The VPS reads the private repo with a read-only deploy key scoped to this repository                                                                                                                                                                                   | [deployment.md §6](deployment.md#6-github-repository-and-deploy-key)                |
| AzuraCast self-update container               | Web-based Docker updates disabled (that container needs root-equivalent Docker access)                                                                                                                                                                                 | [deployment.md §4](deployment.md#4-azuracast)                                       |
| Domain hijack                                 | 2FA on Registro.br; the domain's DNS is managed only there                                                                                                                                                                                                             | [inventory.md](inventory.md)                                                        |
| Data loss                                     | Daily SQLite backup (14 days) + AzuraCast's own backups                                                                                                                                                                                                                | `infra/scripts/backup.sh`, [operations.md](operations.md#backups)                   |
| Vulnerable dependencies                       | Pinned versions, frozen `bun.lock`, Dependabot, `bun audit` in CI                                                                                                                                                                                                      | `.github/`                                                                          |
| Corporate registry leakage                    | `bunfig.toml`/`.npmrc` force the public npm registry; `bun.lock` must contain no private URLs                                                                                                                                                                          | [local-development.md](local-development.md#package-registry-corporate-machines)    |

## Privacy (Brazil's LGPD)

- **IP addresses are never stored.** Only an HMAC (keyed with `IP_HASH_SECRET`) is used for
  rate limits. Logs contain neither IPs nor letter contents.
- **Retention:** letters are deleted after `LETTER_RETENTION_DAYS` (default 90).
- **Data collected:** public Habbo nick, song name and message. No e-mail, no password.
- **Backoffice:** for team members only the Discord user id, display name and avatar id, plus
  the last login time. No e-mail, no Discord token. Sessions keep no IP and no user agent.
- **Discord:** when enabled, nick, song and message are also posted to the team's private
  channel. Keep it private and clean old messages periodically.
- **Avatars** are loaded directly from Habbo's public imaging server (`referrerPolicy="no-referrer"`).
- Fonts are self-hosted (no Google Fonts), so visitors are not tracked by third parties.

## Pre-release checklist

- [ ] `bun run check` passes
- [ ] Production secrets freshly generated (`openssl rand -hex 32`), files `chmod 600`
- [ ] `CORS_ORIGINS` (compose) lists only the real domains
- [ ] CSP in `apps/web/vercel.json` lists the real domains
- [ ] `ssh root@<IP>` refused; password login for `tora` refused
- [ ] `http://<IP>:8080` and `http://<IP>:8000` do not answer from outside
- [ ] Backup ran (`ls ~/backups/radio-tora`) and a restore was tested once
- [ ] AzuraCast admin has a strong password and 2FA
- [ ] Registro.br account has 2FA
- [ ] The Discord letters channel is private
- [ ] Discord app: only the production redirect URL registered; `AUTH_DEV_LOGIN` not set
- [ ] `BOOTSTRAP_ADMIN_DISCORD_IDS` lists only the radio's owner(s)

Incident response (leaked token, webhook, keys): see
[operations.md → If a secret leaks](operations.md#if-a-secret-leaks).

## Known limitations

- Letter nicks are **not verified**: anyone can send a letter using someone else's nick. The
  nick-based features are just for fun. If one ever needs to be trustworthy, verify nicks through a
  code placed in the Habbo profile motto.
- Backoffice security depends on each member's Discord account: ask the team to enable 2FA in
  Discord.
- Rate limits are in memory and reset when the API restarts. Acceptable with a single instance.
- A failed deploy leaves the new (unhealthy) API container running; fix forward by reverting the
  commit.
