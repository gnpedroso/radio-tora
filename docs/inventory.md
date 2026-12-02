# Inventory

Every real value used by Rádio Tora, in one place. **No secrets here**: passwords, tokens and
private keys live only in a password manager, in GitHub secrets or in `.env` files on the server.

Last reviewed: 2026-12-01.

## Domains and URLs

| What            | Value                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------- |
| Domain          | `radiotora.com.br`                                                                          |
| Registrar       | Registro.br (account tied to the owner's CPF, service provider set to **NENHUM**)           |
| DNS hosting     | Registro.br free DNS servers (`a.sec.dns.br`, `b.sec.dns.br`, DNSSEC on), **advanced mode** |
| Public website  | `https://www.radiotora.com.br` (canonical)                                                  |
| Apex redirect   | `https://radiotora.com.br` → 308 → `https://www.radiotora.com.br` (done by Vercel)          |
| API             | `https://api.radiotora.com.br`                                                              |
| AzuraCast panel | `https://radio.radiotora.com.br`                                                            |
| Audio stream    | `https://radio.radiotora.com.br/listen/radio_tora/radio.mp3`                                |
| Pop-up player   | `https://www.radiotora.com.br/player`                                                       |

### DNS zone (Registro.br, advanced mode)

| Type  | Name             | Data                                   | Points to               |
| ----- | ---------------- | -------------------------------------- | ----------------------- |
| A     | `api`            | `189.24.38.176`                        | VPS (Caddy → API)       |
| A     | `radio`          | `189.24.38.176`                        | VPS (Caddy → AzuraCast) |
| A     | _(empty = apex)_ | `216.198.79.1`                         | Vercel                  |
| CNAME | `www`            | `e845895a3cbaa2c8.vercel-dns-017.com.` | Vercel                  |

Registro.br does not accept `@`; leave the name **empty** for the apex record. If Vercel ever
shows different values (Settings → Domains), Vercel wins: update the zone to match.

## Server (VPS)

| What                   | Value                                                                  |
| ---------------------- | ---------------------------------------------------------------------- |
| Provider / plan        | Hostinger **KVM 1** (1 vCPU, 4 GB RAM, 50 GB NVMe, 4 TB traffic)       |
| Location               | São Paulo, Brazil                                                      |
| OS                     | Ubuntu 24.04 LTS (24.04.5 at install time)                             |
| Public IPv4            | `189.24.38.176`                                                        |
| Hostname               | `srv2226609`                                                           |
| SSH host key (ED25519) | `SHA256:ueecd4YWXarEKrptsYkDvu21taZty3mBaZvbpt0w6Zc`                   |
| Admin user             | `tora` (sudo + docker groups, SSH key only)                            |
| `root`                 | SSH login **disabled**; usable only from the Hostinger browser console |
| Timezone               | `America/Sao_Paulo`                                                    |
| Emergency access       | Hostinger panel → VPS → browser terminal (root + root password)        |

### Open ports (internet-facing)

| Port                     | Service                               |
| ------------------------ | ------------------------------------- |
| 22/tcp                   | SSH (key only, fail2ban)              |
| 80/tcp, 443/tcp, 443/udp | Caddy (HTTPS for `api.` and `radio.`) |
| 8005/tcp                 | AzuraCast live DJ input (BUTT/Mixxx)  |

Everything else is closed: ufw for host services, plus the `RADIO_TORA` iptables chain hooked
into `DOCKER-USER` that drops external traffic to 8080, 8443, 2022 and 8000–8499 (Docker
bypasses ufw for published ports).

### Paths on the server

| Path                                        | What                                                        |
| ------------------------------------------- | ----------------------------------------------------------- |
| `/var/azuracast`                            | AzuraCast install (`docker.sh`, `.env`, `azuracast.env`)    |
| `/home/tora/radio-tora`                     | Git clone of this repository (read-only deploy key)         |
| `/home/tora/radio-tora/infra/.env.api`      | API secrets (`chmod 600`)                                   |
| `/home/tora/radio-tora/infra/.env.caddy`    | Let's Encrypt e-mail (`chmod 600`)                          |
| `/home/tora/backups/radio-tora`             | Daily SQLite backups (14 days)                              |
| `/usr/local/sbin/radio-tora-firewall.sh`    | Docker port firewall (run by `radio-tora-firewall.service`) |
| `/etc/ssh/sshd_config.d/10-radio-tora.conf` | SSH hardening                                               |

## AzuraCast

| What                      | Value                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------ |
| Version / channel         | v0.24.1, **Stable** release channel                                                  |
| HTTP / HTTPS ports        | `8080` / `8443` (closed to the internet; reached via Caddy or SSH tunnel)            |
| Docker network            | `azuracast_default`                                                                  |
| Container name            | `azuracast`                                                                          |
| Web-based image updates   | **disabled** (update over SSH)                                                       |
| Bot/crawler blocking      | **enabled**                                                                          |
| Station name / short name | `Rádio Tora` / **`radio_tora`** (no accent!)                                         |
| Frontend / backend        | Icecast / Liquidsoap (AutoDJ)                                                        |
| "Use Web Proxy for Radio" | **on**                                                                               |
| "Prefer Browser URL"      | on during setup via tunnel; **off** in production                                    |
| Site Base URL             | `http://localhost:8080` during setup; `https://radio.radiotora.com.br` in production |
| Live DJ port              | `8005` (mount `/`)                                                                   |
| On-demand streaming       | **off**                                                                              |
| Public pages              | on (may be turned off later; see operations runbook)                                 |

## Code, CI and hosting

| What                | Value                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| Repository          | `github.com/gnpedroso/radio-tora` (**private**), branch `main`                                   |
| VPS read access     | Deploy key "VPS São Paulo" (read-only), key file `~/.ssh/github_deploy` on the VPS               |
| CI                  | GitHub Actions, `.github/workflows/ci.yml` (lint, typecheck, tests, build, Docker build, deploy) |
| Auto-deploy         | Job `deploy` → SSH as `tora` with a key restricted to `infra/scripts/deploy.sh`                  |
| GitHub environment  | `Production` (created by Vercel's GitHub integration; no required reviewers)                     |
| Environment secrets | `VPS_HOST`, `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS`                                                     |
| Website hosting     | Vercel, project imported from the repo, **Root Directory `apps/web`**                            |
| Vercel env vars     | `VITE_API_URL=https://api.radiotora.com.br`, `VITE_HABBO_HOTEL=com.br`, `VITE_CHRISTMAS=true`    |
| Dependency updates  | Dependabot (npm weekly, GitHub Actions and Docker monthly)                                       |

## Operator workstation (macOS)

| What                 | Value                                                                                                             |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| SSH key for the VPS  | `~/.ssh/radio_tora` (+ `.pub`), passphrase-protected, backed up in a password manager                             |
| SSH alias            | `radio-tora` in `~/.ssh/config` (user `tora`, `LocalForward 8080 127.0.0.1:8080`)                                 |
| Local project folder | `~/Documents/projects/radio-tora` (not yet a git clone)                                                           |
| Package registry     | Public npm, forced per project by `bunfig.toml` and `.npmrc` (the machine has a corporate registry in `~/.npmrc`) |

## Where the secrets are (names only)

| Secret                                                 | Stored in                                                                  |
| ------------------------------------------------------ | -------------------------------------------------------------------------- |
| VPS root password                                      | Password manager (Hostinger console only)                                  |
| `tora` sudo password                                   | Password manager                                                           |
| `~/.ssh/radio_tora` private key + passphrase           | Operator Mac + password manager                                            |
| `ADMIN_TOKEN`, `IP_HASH_SECRET`, `DISCORD_WEBHOOK_URL` | `infra/.env.api` on the VPS                                                |
| `ACME_EMAIL`                                           | `infra/.env.caddy` on the VPS                                              |
| CI deploy private key                                  | GitHub environment secret `VPS_SSH_KEY` (deleted from the VPS after setup) |
| AzuraCast admin login                                  | Password manager (enable 2FA in the AzuraCast profile)                     |
| Registro.br login                                      | Password manager (enable 2FA)                                              |
| Local dev secrets                                      | `apps/api/.env` on the operator Mac (dev-only values)                      |
