# Security

What can go wrong for a small web radio and how each risk is handled. If you change anything
listed here, update this file, [CLAUDE.md](../CLAUDE.md) and the tests.

## Threats and defenses

| Risk                                          | Defense                                                                                                                                                                                                                                                                | Where                                                                                              |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Letter ("cartinha") spam/flood                | 3 per IP every 10 min, 20 per IP per day, 5 per nick per hour, same song blocked for 6 h, honeypot field, links forbidden in song and message                                                                                                                          | `lib/rate-limit.ts`, `modules/letters/service.ts`, `packages/shared/src/schemas.ts`                |
| Request floods                                | 600 req/min per IP (high on purpose: Brazilian CGNAT puts many homes behind one IP); SSE connection caps (20 per IP, 500 total; above that clients fall back to 15 s polling)                                                                                          | `app.ts`, `modules/now-playing/routes.ts`                                                          |
| XSS through nick/message                      | Nick limited to an allow-list of characters; control and invisible characters stripped; React escapes output; `dangerouslySetInnerHTML` banned by the linter; CSP `script-src 'self'`                                                                                  | `packages/shared`, `biome.json`, `apps/web/vercel.json`                                            |
| SQL injection                                 | Every query uses named parameters; no string concatenation                                                                                                                                                                                                             | `modules/*/repository.ts`                                                                          |
| SSRF                                          | The API only calls the AzuraCast base URL from its configuration, never a user-supplied URL; no redirects followed; 5 s timeout; responses capped at 512 KB                                                                                                            | `lib/azuracast.ts`                                                                                 |
| Malicious/unexpected AzuraCast data           | Responses validated with Zod; any non-http(s) URL (e.g. `javascript:`) is dropped                                                                                                                                                                                      | `lib/azuracast.ts`, `modules/now-playing/azuracast.ts`                                             |
| Secret leaks                                  | Secrets only in `.env` files (git-ignored, `chmod 600`); the API refuses weak or example secrets; nothing sensitive in `VITE_*`; no production sourcemaps; non-secret config kept separately in the compose file                                                       | `env.ts`, `.gitignore`, `vite.config.ts`, `infra/docker-compose.yml`                               |
| Admin abuse                                   | 64-char token, constant-time comparison, rate limit, failed attempts logged; optional IP allow-list in Caddy; no admin UI on the website                                                                                                                               | `lib/auth.ts`, `infra/Caddyfile`                                                                   |
| Internal error disclosure                     | Global handler returns generic messages, never stack traces                                                                                                                                                                                                            | `lib/errors.ts`                                                                                    |
| Clickjacking / MIME sniffing                  | `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`                                                                                                                                                                                                           | `apps/web/vercel.json`, `app.ts`                                                                   |
| Open CORS                                     | Closed list in `CORS_ORIGINS`; in production only `https://` origins and never `*` (startup fails otherwise)                                                                                                                                                           | `env.ts`, `app.ts`                                                                                 |
| Oversized bodies / simple DoS                 | 4 KB for letters, 64 KB for admin routes and at Caddy                                                                                                                                                                                                                  | `modules/letters/routes.ts`, `infra/Caddyfile`                                                     |
| Discord abuse (`@everyone`, formatting, spam) | Only the API calls the webhook; `allowed_mentions: { parse: [] }`; markdown and mentions escaped; links forbidden; queued sends with timeouts; webhook URL format validated                                                                                            | `modules/letters/discord.ts`, `env.ts`                                                             |
| Server compromise                             | SSH key-only, no root login, `AllowUsers tora`, fail2ban, firewall, unattended security upgrades                                                                                                                                                                       | `infra/scripts/setup-server.sh`                                                                    |
| Exposed internal ports                        | API publishes no port; AzuraCast 8080/8443/2022/8000–8499 dropped from outside by the `RADIO_TORA` chain in `DOCKER-USER` (Docker bypasses ufw)                                                                                                                        | `infra/docker-compose.yml`, `setup-server.sh`                                                      |
| Compromised container                         | Non-root user, read-only filesystem, all capabilities dropped, `no-new-privileges`, memory and PID limits                                                                                                                                                              | `infra/docker-compose.yml`, `apps/api/Dockerfile`                                                  |
| Auto-deploy used to break into the VPS        | The CI key is `restrict` + forced command: it can only run `deploy.sh` (no shell, no forwarding, no other commands); the VPS identity is pinned in `VPS_KNOWN_HOSTS`; deploys only from `main` and only after CI passes; the private key exists only in GitHub secrets | `.github/workflows/ci.yml`, [deployment.md §10](deployment.md#10-automatic-deploys-github-actions) |
| Code exfiltration from the VPS                | The VPS reads the private repo with a read-only deploy key scoped to this repository                                                                                                                                                                                   | [deployment.md §6](deployment.md#6-github-repository)                                              |
| AzuraCast self-update container               | Web-based Docker updates disabled (that container needs root-equivalent Docker access)                                                                                                                                                                                 | [deployment.md §4](deployment.md#4-install-azuracast-vps)                                          |
| Domain hijack                                 | 2FA on Registro.br; the domain's DNS is managed only there                                                                                                                                                                                                             | [inventory.md](inventory.md)                                                                       |
| Data loss                                     | Daily SQLite backup (14 days) + AzuraCast's own backups                                                                                                                                                                                                                | `infra/scripts/backup.sh`, [operations.md](operations.md#backups)                                  |
| Vulnerable dependencies                       | Pinned versions, frozen `bun.lock`, Dependabot, `bun audit` in CI                                                                                                                                                                                                      | `.github/`                                                                                         |
| Corporate registry leakage                    | `bunfig.toml`/`.npmrc` force the public npm registry; `bun.lock` must contain no private URLs                                                                                                                                                                          | [local-development.md](local-development.md#package-registry-corporate-machines)                   |

## Privacy (Brazil's LGPD)

- **IP addresses are never stored.** Only an HMAC (keyed with `IP_HASH_SECRET`) is used for
  rate limits. Logs contain neither IPs nor letter contents.
- **Retention:** letters are deleted after `LETTER_RETENTION_DAYS` (default 90).
- **Data collected:** public Habbo nick, song name and message. No e-mail, no password.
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

Incident response (leaked token, webhook, keys): see
[operations.md → If a secret leaks](operations.md#if-a-secret-leaks).

## Known limitations

- Letter nicks are **not verified**: anyone can send a letter using someone else's nick. The
  "Ajudantes" ranking is just for fun. If it ever needs to be trustworthy, verify nicks through a
  code placed in the Habbo profile motto.
- Rate limits are in memory and reset when the API restarts. Acceptable with a single instance.
- A failed deploy leaves the new (unhealthy) API container running; fix forward by reverting the
  commit.
