# Deployment runbook

Step-by-step procedure to build Rádio Tora's production environment from scratch. Follow the
sections in order.

Real values (IP, domain, names) are in [inventory.md](inventory.md). Day-to-day tasks are in
[operations.md](operations.md).

Commands marked **(Mac)** run on the operator's computer; **(VPS)** run on the server as `tora`
unless stated otherwise.

1. [Operator SSH key](#1-operator-ssh-key)
2. [VPS](#2-vps)
3. [Server hardening](#3-server-hardening)
4. [AzuraCast](#4-azuracast)
5. [Domain and DNS](#5-domain-and-dns)
6. [GitHub repository and deploy key](#6-github-repository-and-deploy-key)
7. [API + Caddy](#7-api--caddy)
8. [AzuraCast production settings](#8-azuracast-production-settings)
9. [Website on Vercel](#9-website-on-vercel)
10. [Automatic deploys](#10-automatic-deploys)
11. [Backoffice login (Discord)](#11-backoffice-login-discord)
12. [Final checklist](#12-final-checklist)

---

## 1. Operator SSH key

**(Mac)** Create a key dedicated to this project:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/radio_tora -C "radio-tora"
```

- Set a passphrase and store it in your password manager.
- Store a copy of the private key in your password manager:
  `pbcopy < ~/.ssh/radio_tora`, paste it into a secure note.
- Only the public key (`~/.ssh/radio_tora.pub`) is ever copied to servers.

## 2. VPS

Requirements: **Ubuntu 24.04 LTS, 4 GB RAM or more, 40 GB disk or more, datacenter in São Paulo.**
Plan in use: Hostinger KVM 1 (see inventory). Upgrade to KVM 2 from the panel if needed.

When creating the VPS:

1. OS: plain **Ubuntu 24.04** (no control-panel template).
2. Region: **São Paulo**.
3. Root password: strong, stored in the password manager (used only in the provider's browser
   console from now on).
4. SSH key: paste `~/.ssh/radio_tora.pub`.

**(Mac)** Add the SSH alias (replace the IP):

```bash
cat >> ~/.ssh/config <<'CFG'

Host radio-tora
  HostName 189.24.38.176
  User root
  IdentityFile ~/.ssh/radio_tora
  IdentitiesOnly yes
  AddKeysToAgent yes
  UseKeychain yes
  LocalForward 8080 127.0.0.1:8080
CFG
chmod 600 ~/.ssh/config
```

If the key was not added at creation: `ssh-copy-id -i ~/.ssh/radio_tora.pub radio-tora`.

**Verify the server's identity** before answering `yes` on the first connection. In the
provider's browser console (root), run:

```bash
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

Answer `yes` only if the `SHA256:...` shown by SSH on your Mac is the same.

**(Mac)** Confirm key-only access works:

```bash
ssh -i ~/.ssh/radio_tora -o IdentitiesOnly=yes -o PasswordAuthentication=no root@189.24.38.176 "echo key ok"
```

## 3. Server hardening

`infra/scripts/setup-server.sh` configures:

- package upgrades + unattended security upgrades; timezone `America/Sao_Paulo`;
- admin user `tora` (sudo + docker groups, sudo password, your public key);
- SSH: no root login, no passwords, `AllowUsers tora`, `MaxAuthTries 3`;
- ufw: 22, 80, 443/tcp+udp, 8005; fail2ban for SSH;
- Docker;
- `radio-tora-firewall.service`: blocks external access to 8080, 8443, 2022 and 8000–8499
  (except 8005) through the `DOCKER-USER` chain, since Docker-published ports bypass ufw.

Run it:

```bash
# (Mac) from the project folder
scp infra/scripts/setup-server.sh radio-tora:/root/

# (VPS, as root)
ssh radio-tora
lsb_release -ds                               # Ubuntu 24.04.x LTS
bash /root/setup-server.sh tora "$(grep radio-tora /root/.ssh/authorized_keys)"
```

It asks for the `tora` password (store it in the password manager). Keep the root session open.

**(VPS, as root)** Verify:

```bash
systemctl is-active radio-tora-firewall fail2ban docker        # active x3
ufw status                                                     # 22, 80, 443, 443/udp, 8005
iptables -L RADIO_TORA -n                                      # RETURN 8005; DROP 8080, 8443, 2022, 8000:8499
sshd -T | grep -E "^(permitrootlogin|passwordauthentication|allowusers)"
# permitrootlogin no / passwordauthentication no / allowusers tora
```

**(Mac, new terminal)** Switch the alias to `tora` and test:

```bash
sed -i '' '/^Host radio-tora$/,/^Host /s/^  User root$/  User tora/' ~/.ssh/config
ssh radio-tora
sudo whoami      # root (after typing tora's password)
docker ps        # empty table
```

When all three work, close the root session.

## 4. AzuraCast

**(VPS)** Install with the official installer:

```bash
sudo mkdir -p /var/azuracast && cd /var/azuracast
sudo curl -fsSL https://raw.githubusercontent.com/AzuraCast/AzuraCast/main/docker.sh -o docker.sh
sudo chmod a+x docker.sh
sudo ./docker.sh install
```

Installer answers:

| Prompt                           | Answer                                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Release channel                  | **Stable**. When the prompt says the current channel is Stable, answer **N**. If the script updates itself, run `sudo ./docker.sh install` again. |
| Update the Docker utility script | **Y**                                                                                                                                             |
| Customize ports                  | **Yes**                                                                                                                                           |
| HTTP port                        | **8080**                                                                                                                                          |
| HTTPS port                       | **8443**                                                                                                                                          |
| SFTP port, radio ports           | defaults                                                                                                                                          |
| Web-based Docker image updates   | **No**                                                                                                                                            |
| Block common bots and crawlers   | **Yes**                                                                                                                                           |
| Let's Encrypt / HTTPS            | **Do not enable** (Caddy handles HTTPS)                                                                                                           |

If the ports prompt did not appear: set `AZURACAST_HTTP_PORT=8080` and
`AZURACAST_HTTPS_PORT=8443` in `/var/azuracast/.env`, then
`sudo docker compose down && sudo docker compose up -d`.

Verify:

```bash
grep -E "AZURACAST_(HTTP|HTTPS)_PORT" /var/azuracast/.env      # 8080 / 8443
docker ps --format "table {{.Names}}\t{{.Status}}"            # azuracast  Up
docker network ls | grep azuracast                            # azuracast_default
```

### Initial configuration (through the SSH tunnel)

Port 8080 is closed to the internet. While `ssh radio-tora` is open (the alias has
`LocalForward 8080 127.0.0.1:8080`), the panel is at **http://localhost:8080** on the Mac.

1. Create the **admin account**; store the password in the password manager; enable **2FA** in
   the profile.
2. **Site Base URL:** `http://localhost:8080` (include `http://`).
3. **Prefer Browser URL:** on.
4. **Use Web Proxy for Radio:** on.
5. **Create the station:**
   - Name: `Rádio Tora`
   - **Short name (URL stub): `radio_tora`**. Always check this field: it must contain only
     lowercase letters, digits and `_`, no accents.
   - Frontend: Icecast. Backend: Liquidsoap.
   - Number of visible recent songs: `5`
   - Enable public pages: **yes**
   - On-demand streaming: **no**
   - Station website: leave empty for now
6. **Media → Music Files:** upload MP3s → select them → **Playlists** → add them to an active
   playlist (the "Playlists" column must show it). Check title and artist tags with **Edit**.
7. Click **Start Station**. In **Overview**, the broadcasting service (Icecast) and the AutoDJ
   (Liquidsoap) must be **Running**.

Verify:

```bash
# (VPS)
curl -sI http://127.0.0.1:8000/radio.mp3 | head -1                                  # HTTP/1.1 200 OK
curl -s http://127.0.0.1:8080/api/stations | grep -oE '"(shortcode|listen_url)":"[^"]*"'
# shortcode "radio_tora", listen_url .../listen/radio_tora/radio.mp3
```

In the Mac browser (tunnel open), `http://localhost:8080/listen/radio_tora/radio.mp3` plays and
`http://localhost:8080/api/nowplaying` returns the station.

## 5. Domain and DNS

### Registro.br account

1. Log in at registro.br and enable **2FA**.
2. **Titularidade** → your CPF → **Provedor de Serviços**: it must be **NENHUM** (Registro.br).
   If another provider is set, choose **Selecionar outro provedor → NENHUM** and accept the terms.

### Register

1. Search `radiotora.com.br` → register (1 year) → pay (Pix is fastest).
2. In the order's **DNS (optional)** step, leave all server fields **empty** (uses Registro.br's
   free DNS).

### Zone

After payment is confirmed: domain page → **Configurar endereçamento** → **MODO AVANÇADO**.
Add each record with **NOVA ENTRADA**, then **SALVAR ALTERAÇÕES**:

| Type  | Name      | Data                                 |
| ----- | --------- | ------------------------------------ |
| A     | `api`     | VPS IP                               |
| A     | `radio`   | VPS IP                               |
| A     | _(empty)_ | Vercel apex IP (from section 9)      |
| CNAME | `www`     | Vercel CNAME target (from section 9) |

- In **Name**, type only the subdomain (`api`, `radio`, `www`); leave it empty for the apex
  (`@` is not accepted).
- Every A record must have an IP. Delete any row without data before saving.
- If the CNAME target is not accepted with a trailing dot, remove the dot.

### Check propagation (Mac)

```bash
dig +short NS radiotora.com.br                        # a.sec.dns.br, b.sec.dns.br
dig +short @a.sec.dns.br radio.radiotora.com.br       # published at the source
dig +short @1.1.1.1 radio.radiotora.com.br            # visible to public resolvers
```

Query `a.sec.dns.br` (the servers listed by `dig NS`), not `a.auto.dns.br`. Allow up to 1–2 hours
after saving. If public resolvers answer but the Mac does not, flush its cache:
`sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder`. On the VPS: `getent hosts radio.radiotora.com.br api.radiotora.com.br`.

## 6. GitHub repository and deploy key

Repository: `github.com/gnpedroso/radio-tora` (**private**). `.gitignore` excludes `.env` files,
`apps/api/data/`, `dist/`, `node_modules/` and `_to_delete/`, and keeps `*.env.example`.

**(VPS)** Create a read-only deploy key:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" -C "radio-tora-vps"
cat ~/.ssh/github_deploy.pub
```

GitHub → repo → **Settings → Deploy keys → Add deploy key**: title `VPS São Paulo`, paste the
key, **"Allow write access" unchecked**.

```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
chmod 600 ~/.ssh/config
ssh -T git@github.com
# accept only GitHub's fingerprint: SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU
git clone git@github.com:gnpedroso/radio-tora.git ~/radio-tora
```

## 7. API + Caddy

Caddy serves HTTPS (automatic Let's Encrypt) for `api.` and `radio.`. Caddy and the API join
AzuraCast's Docker network and reach the `azuracast` container directly.

The server holds **only secrets**; all other settings are in `infra/docker-compose.yml`.

**(VPS)** Create the secret files:

```bash
cd ~/radio-tora/infra
cp .env.api.example .env.api
cp .env.caddy.example .env.caddy
chmod 600 .env.api .env.caddy
sed -i -e "s/^ADMIN_TOKEN=.*/ADMIN_TOKEN=$(openssl rand -hex 32)/" \
       -e "s/^IP_HASH_SECRET=.*/IP_HASH_SECRET=$(openssl rand -hex 32)/" .env.api
nano .env.caddy      # ACME_EMAIL=<your e-mail>
```

Optional: set `DISCORD_WEBHOOK_URL` in `.env.api` ([operations.md](operations.md#enable-discord-notifications-for-letters)).
If AzuraCast's network is not `azuracast_default`, create `infra/.env` with
`AZURACAST_NETWORK=<name>`.

**(VPS)** When `api.` and `radio.` resolve to the VPS (section 5), run the first deploy and seed
the team:

```bash
getent hosts radio.radiotora.com.br api.radiotora.com.br      # both → VPS IP
~/radio-tora/infra/scripts/deploy.sh
cd ~/radio-tora/infra && docker compose exec api bun apps/api/src/db/seed.ts
```

Verify:

```bash
docker compose ps                                                         # api healthy, caddy Up
docker compose logs caddy --tail 50 | grep -i "certificate obtained"      # api. and radio.
curl -s https://api.radiotora.com.br/health; echo                         # {"ok":true,"db":true,...}
curl -s https://api.radiotora.com.br/now-playing; echo                    # "online":true + song
curl -sI https://radio.radiotora.com.br/listen/radio_tora/radio.mp3 | head -1   # 200
```

## 8. AzuraCast production settings

Open `https://radio.radiotora.com.br` and set:

| Setting                                          | Value                            |
| ------------------------------------------------ | -------------------------------- |
| Administration → System Settings → Site Base URL | `https://radio.radiotora.com.br` |
| Prefer Browser URL                               | **off**                          |
| Use Web Proxy for Radio                          | **on**                           |
| Station → Edit Station Settings → website        | `https://www.radiotora.com.br`   |

## 9. Website on Vercel

1. vercel.com → **Add New → Project** → import `gnpedroso/radio-tora` (give the Vercel GitHub
   app access to this repository only).
2. **Root Directory:** `apps/web`. Install, build, rewrites and security headers come from
   `apps/web/vercel.json`.
3. **Environment Variables** (Production):

   | Name               | Value                               |
   | ------------------ | ----------------------------------- |
   | `VITE_API_URL`     | `https://api.radiotora.com.br`      |
   | `VITE_HABBO_HOTEL` | `com.br`                            |
   | `VITE_CHRISTMAS`   | `true` (`false` after the holidays) |

   `VITE_*` values are public: never put secrets there.
4. **Deploy.**
5. **Settings → Domains → Add:** enter `radiotora.com.br` only, keep **"Redirect apex domains to
   www"** checked, environment **Production** → **Add Domain**. Vercel creates both
   `radiotora.com.br` (308 → www) and `www.radiotora.com.br`.
6. Copy the records Vercel shows (**A `@`** and **CNAME `www`**) into the Registro.br zone
   (section 5). Use the refresh button until both domains show **Valid Configuration**.
7. If any domain changes, update the CSP in `apps/web/vercel.json` (`connect-src` for `api.`,
   `media-src` and `img-src` for `radio.`).

## 10. Automatic deploys

Every push to `main` that passes CI is deployed automatically:

- **Website:** Vercel.
- **API, Caddy and compose config:** CI job `deploy` (after `check` and `docker-api` succeed)
  connects to the VPS as `tora` and runs `infra/scripts/deploy.sh`. The key it uses is
  restricted to that script (`restrict,command="..."`).

**(VPS)** Create the CI key:

```bash
ssh-keygen -t ed25519 -f ~/ci_deploy -N "" -C "github-actions-deploy"
printf 'restrict,command="%s" %s\n' "$HOME/radio-tora/infra/scripts/deploy.sh" "$(cat ~/ci_deploy.pub)" >> ~/.ssh/authorized_keys
tail -1 ~/.ssh/authorized_keys     # restrict,command="/home/tora/radio-tora/infra/scripts/deploy.sh" ssh-ed25519 ...
cat ~/ci_deploy                    # copy everything, including the BEGIN/END lines
```

**(Mac)** Capture the server's host key and check the fingerprint against the inventory:

```bash
ssh-keyscan -t ed25519 189.24.38.176 2>/dev/null > /tmp/vps_known_hosts
ssh-keygen -lf /tmp/vps_known_hosts
cat /tmp/vps_known_hosts
```

**GitHub** → repo → **Settings → Environments → Production** (created by the Vercel
integration). **Required reviewers: off.** Add these **environment secrets**:

| Secret            | Value                                |
| ----------------- | ------------------------------------ |
| `VPS_HOST`        | VPS IP                               |
| `VPS_SSH_KEY`     | content of `~/ci_deploy`             |
| `VPS_KNOWN_HOSTS` | the line from `/tmp/vps_known_hosts` |

**(VPS)** Delete the private key from the server:

```bash
rm ~/ci_deploy ~/ci_deploy.pub
```

Test: push a commit to `main` and check **Actions → CI → deploy**.

## 11. Backoffice login (Discord)

The team logs in at `https://www.radiotora.com.br/backoffice` with Discord. No Discord server or
channel is needed, only a Discord **application** (it gives the login button its identity).

1. Open https://discord.com/developers/applications (logged in with your Discord account) →
   **New Application** → name `Rádio Tora` → accept the terms → **Create**.
2. **OAuth2** → **Redirects** → **Add Redirect**:
   `https://api.radiotora.com.br/auth/discord/callback` → **Save Changes**. Register only this URL.
3. On the same page copy the **Client ID**, then **Reset Secret** → copy the **Client Secret**
   (store it in the password manager; Discord shows it once).
4. Get your Discord **user id**: Discord app → **Settings → Advanced → Developer Mode** on; then
   right-click your name → **Copy User ID**.
5. **(VPS)** Fill in the three values and apply:

   ```bash
   cd ~/radio-tora/infra
   nano .env.api
   # DISCORD_CLIENT_ID=<client id>
   # DISCORD_CLIENT_SECRET=<client secret>
   # BOOTSTRAP_ADMIN_DISCORD_IDS=<your user id>
   docker compose up -d
   docker compose ps          # api healthy
   ```

6. Open `https://www.radiotora.com.br/backoffice` → **Entrar com Discord** → authorize. You land
   in the backoffice as Admin. Invite the rest of the team as described in
   [operations.md → Backoffice](operations.md#backoffice).

The other backoffice settings (`PUBLIC_API_URL`, `BACKOFFICE_URL`, `SESSION_DAYS`) are already in
`infra/docker-compose.yml`. Never set `AUTH_DEV_LOGIN` on the server.

## 12. Final checklist

- [ ] `https://radiotora.com.br` → `https://www.radiotora.com.br`; audio plays; current song,
      schedule and team are shown.
- [ ] `https://www.radiotora.com.br/player` opens the pop-up player.
- [ ] A test letter is accepted, a second one right after shows the cooldown, and it appears in `GET /admin/letters` and in Discord
      (if configured).
- [ ] `curl -I https://api.radiotora.com.br/health` includes `strict-transport-security`.
- [ ] From outside the VPS, `http://<IP>:8080` and `http://<IP>:8000/radio.mp3` do not answer.
- [ ] `ssh root@<IP>` is rejected; password logins are rejected.
- [ ] A push to `main` deploys automatically.
- [ ] Daily backup cron installed and one restore tested ([operations.md](operations.md#backups)).
- [ ] 2FA on AzuraCast admin and Registro.br.
- [ ] Backoffice: you can log in with Discord; another account without an invite is refused; an invite link works once.
- [ ] Headers checked at https://securityheaders.com for the website and the API.
