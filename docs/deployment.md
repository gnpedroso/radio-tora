# Deployment runbook (from zero to on air)

This is the complete, ordered procedure to build Rádio Tora's production environment from
nothing. It is written so that someone who has never seen the project can follow it, and it
records every answer, setting and pitfall we hit the first time.

Real values (IP, domain, names) are in [inventory.md](inventory.md). Day-to-day tasks are in
[operations.md](operations.md). Why things are the way they are: [decisions.md](decisions.md).

**Order:** 1. operator SSH key → 2. VPS → 3. server hardening → 4. AzuraCast → 5. domain + DNS →
6. GitHub repository → 7. API + Caddy → 8. post-deploy AzuraCast settings → 9. Vercel →
10. automatic deploys → 11. final checklist.

Commands marked **(Mac)** run on the operator's computer; **(VPS)** run on the server as `tora`
unless stated otherwise.

---

## 1. Operator SSH key (Mac)

Use a key dedicated to this project, separate from any work keys.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/radio_tora -C "radio-tora"
```

- Set a **passphrase** when asked and store it in your password manager.
- Back up the **private** key (`~/.ssh/radio_tora`) in your password manager too:
  `pbcopy < ~/.ssh/radio_tora`, paste into a secure note. Never share it, never paste it in chats.
- The **public** key (`~/.ssh/radio_tora.pub`) is the only part that goes to servers.

## 2. Create the VPS

Requirements: **Ubuntu 24.04 LTS, ≥ 4 GB RAM, ≥ 40 GB disk, datacenter in São Paulo**
(AzuraCast needs at least 2 GB and recommends 4 GB; the API and Caddy share the machine).

What we chose: Hostinger **KVM 1** (1 vCPU, 4 GB, 50 GB NVMe, 4 TB traffic). It can be
upgraded to KVM 2 from the panel without reinstalling.

At creation:

1. OS: **plain Ubuntu 24.04** (no control-panel template). We stayed on 24.04 because it is the
   release AzuraCast's own marketplace images target; 26.04 works for Docker but was not
   confirmed by AzuraCast at the time.
2. Region: **São Paulo**.
3. Set a **strong root password** and store it in the password manager. After hardening it is
   only used in the provider's browser console (emergency access).
4. SSH key: paste `~/.ssh/radio_tora.pub` if the form offers it. If you skipped it, add it in the
   panel later or with `ssh-copy-id` (below).

### First connection (Mac)

Create the SSH alias (put the real IP):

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

If the key was not added at creation time:

```bash
ssh-copy-id -i ~/.ssh/radio_tora.pub radio-tora      # asks for the root password once
```

**Verify the server's identity before typing `yes`.** On the first connection SSH shows the
server's host key fingerprint. Compare it with the one the server reports from the provider's
browser console:

```bash
# in the browser console (root):
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

Only answer `yes` if both `SHA256:...` values match (ours: see inventory).

Make sure the key works **without** passwords, before hardening disables them:

```bash
ssh -i ~/.ssh/radio_tora -o IdentitiesOnly=yes -o PasswordAuthentication=no root@189.24.38.176 "echo key ok"
```

## 3. Harden the server (`setup-server.sh`)

The script lives in this repo at `infra/scripts/setup-server.sh`. It:

- upgrades packages and enables unattended security upgrades; sets timezone `America/Sao_Paulo`;
- creates the admin user (`tora`), adds it to `sudo` and `docker`, **asks for its sudo password**,
  and installs your public key for it;
- hardens SSH (`/etc/ssh/sshd_config.d/10-radio-tora.conf`): no root login, no passwords,
  `AllowUsers tora`, `MaxAuthTries 3`;
- enables ufw (22, 80, 443/tcp+udp, 8005) and fail2ban for SSH;
- installs Docker (official convenience script);
- installs `radio-tora-firewall.service`, which hooks a `RADIO_TORA` chain into `DOCKER-USER`
  and drops external traffic to 8080, 8443, 2022 and 8000–8499 (except 8005). This is needed
  because **Docker-published ports bypass ufw**.

Copy and run it (repo not on the server yet):

```bash
# (Mac) from the project folder
scp infra/scripts/setup-server.sh radio-tora:/root/

# (VPS, as root)
ssh radio-tora
lsb_release -ds                               # expect: Ubuntu 24.04.x LTS
bash /root/setup-server.sh tora "$(grep radio-tora /root/.ssh/authorized_keys)"
```

Ignore the `do-release-upgrade` notice about 26.04. Do **not** close the root session yet.

### Verify (VPS, still as root)

```bash
systemctl is-active radio-tora-firewall fail2ban docker        # active x3
ufw status                                                     # 22, 80, 443, 443/udp, 8005
iptables -L RADIO_TORA -n                                      # RETURN 8005, DROP 8080/8443/2022/8000:8499
sshd -T | grep -E "^(permitrootlogin|passwordauthentication|allowusers)"
# expect: permitrootlogin no / passwordauthentication no / allowusers tora
```

### Switch to the `tora` user (Mac, in a NEW terminal)

```bash
sed -i '' '/^Host radio-tora$/,/^Host /s/^  User root$/  User tora/' ~/.ssh/config
ssh radio-tora
sudo whoami      # asks for tora's password → root
docker ps        # empty table, no error
```

Only when all three work, `exit` the root session. From now on root cannot log in over SSH.

## 4. Install AzuraCast (VPS)

```bash
sudo mkdir -p /var/azuracast && cd /var/azuracast
sudo curl -fsSL https://raw.githubusercontent.com/AzuraCast/AzuraCast/main/docker.sh -o docker.sh
sudo chmod a+x docker.sh
sudo ./docker.sh install
```

Installer answers:

| Prompt                             | Answer                                              | Why                                                                                                                                                                                                     |
| ---------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Docker / Compose already installed | continue                                            | installed by `setup-server.sh`                                                                                                                                                                          |
| Switch release channel             | until the current channel is **Stable**, then **N** | The prompt flips meaning on each run ("switch to Stable?" / "switch to Rolling?"). When it says the current channel is _Stable_, answer N. If it updates the script, re-run `sudo ./docker.sh install`. |
| Update the Docker utility script   | **Y**                                               | keeps the script in sync with the channel                                                                                                                                                               |
| Customize ports                    | **yes**                                             | Caddy needs 80/443                                                                                                                                                                                      |
| HTTP port                          | **8080**                                            |                                                                                                                                                                                                         |
| HTTPS port                         | **8443**                                            |                                                                                                                                                                                                         |
| SFTP port / radio ports            | defaults                                            |                                                                                                                                                                                                         |
| Web-based Docker image updates     | **no**                                              | the updater container has full Docker (root-equivalent) access                                                                                                                                          |
| Block common bots and crawlers     | **yes**                                             | the AzuraCast pages do not need search engines                                                                                                                                                          |
| Let's Encrypt / HTTPS              | **do not enable**                                   | Caddy handles HTTPS                                                                                                                                                                                     |

If ports were not asked: edit `/var/azuracast/.env` (`AZURACAST_HTTP_PORT=8080`,
`AZURACAST_HTTPS_PORT=8443`) and run `sudo docker compose down && sudo docker compose up -d`.

Check:

```bash
grep -E "AZURACAST_(HTTP|HTTPS)_PORT" /var/azuracast/.env      # 8080 / 8443
docker ps --format "table {{.Names}}\t{{.Status}}"            # azuracast  Up ...
docker network ls | grep azuracast                            # azuracast_default
```

### Initial AzuraCast setup through an SSH tunnel

Port 8080 is closed to the internet. With the `LocalForward` line in the SSH alias, any
`ssh radio-tora` session exposes the panel at `http://localhost:8080` on the Mac. Without it:
`ssh -N -L 8080:127.0.0.1:8080 radio-tora` (keep that terminal open).

In the panel:

1. Create the **admin account** (personal e-mail, strong password in the password manager).
   After login, enable **2FA** in the profile.
2. **Site Base URL**: `http://localhost:8080` for now. The form rejects some values ("This field
   must be a valid URL"): always include `http://`. Optional URL fields such as the station
   website can stay empty.
3. **Prefer Browser URL**: **on** (while using the tunnel).
4. **Use Web Proxy for Radio**: **on**. Streams are then served at `/listen/<station>/...` on the
   same host, which is required because ports 8000–8499 are closed and because an HTTPS site
   cannot play an HTTP stream on a raw port.
5. Create the station:
   - Name: `Rádio Tora`
   - **Short name / URL stub: `radio_tora`**. AzuraCast auto-generates it from the name and
     produced `rádio_tora` (with an accent), which broke every URL
     (`/listen/r%C3%A1dio_tora/...`) and is rejected by the API config. Always check this field.
   - Frontend Icecast, backend Liquidsoap (defaults)
   - Number of visible recent songs: `5`
   - **Enable public pages: yes** (for now; see operations runbook)
   - **On-demand streaming: no** (would expose the music library)
6. **Media → Music Files**: upload a few MP3s, select them, **Playlists → add to the default
   playlist**. Files that are in no playlist are never played (the "Playlists" column must not
   be empty). Fix missing artist/title tags with **Edit**: they are what the website shows.
7. Click **"Start Station"** (green box at the top left). In **Overview**, both the broadcasting
   service (Icecast) and the AutoDJ (Liquidsoap) must show **Running**.

Verify:

```bash
# (VPS) Icecast serves audio directly
curl -sI http://127.0.0.1:8000/radio.mp3 | head -1                       # HTTP/1.1 200 OK
# (VPS) station short name and listen URL as AzuraCast sees them
curl -s http://127.0.0.1:8080/api/stations | grep -oE '"(shortcode|listen_url)":"[^"]*"'
```

```text
(Mac browser, tunnel open)
http://localhost:8080/listen/radio_tora/radio.mp3      → plays
http://localhost:8080/api/nowplaying                   → JSON with the station (not [])
```

`/api/nowplaying` returns `[]` until the station is started and the first now-playing sync ran.

## 5. Domain and DNS (Registro.br)

### Register the domain

`.com.br` requires a CPF/CNPJ. Each CPF has a single "titular" record at Registro.br, and that
record has a **service provider** that is the only one allowed to register `.br` domains for it.
Ours was linked to GoDaddy from an old purchase, so both Hostinger and Registro.br refused.

Fix (Registro.br → log in → **Titularidade** → your CPF → **Provedor de Serviços** →
**Selecionar outro provedor**):

- **NENHUM** → Registro.br administers it directly; pay in BRL (Pix/card/boleto). **Chosen.**
- `HSTDOMAINS (127)` → Hostinger becomes the provider (would be paid in the Hostinger account
  currency).

Any active `.br` domains under the same CPF move with the provider change.

Then: search `radiotora.com.br` → register (1 year) → pay. In the **DNS (optional)** step of the
order, leave the three "Servidor" fields **empty** so Registro.br's free DNS is used. Enable
**2FA** on the Registro.br account (whoever controls it can hijack the domain).

### Create the zone

Records can only be edited after payment is confirmed and the "domain in transition" notice is
gone (a few minutes; the "external DNS in ~2h" notice only matters for third-party DNS).

Domain page → **Configurar endereçamento** → **MODO AVANÇADO** (the basic mode only sets the apex
and e-mail). Switching to advanced mode locks basic mode for ~2 hours; that is fine.

Add with **NOVA ENTRADA**, then **SALVAR ALTERAÇÕES**:

| Type  | Name      | Data                                      |
| ----- | --------- | ----------------------------------------- |
| A     | `api`     | VPS IP                                    |
| A     | `radio`   | VPS IP                                    |
| A     | _(empty)_ | Vercel apex IP (from Vercel, step 9)      |
| CNAME | `www`     | Vercel CNAME target (from Vercel, step 9) |

Pitfalls:

- Type only `api` / `radio` / `www` in **Name**; the panel appends `.radiotora.com.br`.
- Registro.br rejects `@`: leave the name empty for the apex.
- An **A record with empty data** (it appeared after enabling advanced mode) makes the whole save
  fail with "Endereço IP inválido". Delete it with the **×**.
- If the CNAME target is rejected with the trailing dot, remove the dot.

### Check propagation (Mac)

```bash
dig +short NS radiotora.com.br                          # a.auto.dns.br / b.auto.dns.br → delegated
dig @a.auto.dns.br radiotora.com.br SOA +short          # zone exists (serial changes on publish)
dig +short @a.auto.dns.br radio.radiotora.com.br        # record published at the source
dig +short @1.1.1.1 radio.radiotora.com.br              # public resolvers see it
```

New domains can take **1–2 hours** for the first zone publication. Resolvers cache the
"does not exist" answer for the SOA minimum TTL (900 s), so a machine that asked too early (the
VPS, your Mac) is the last to see the change. On the VPS: `getent hosts radio.radiotora.com.br`.

## 6. GitHub repository

The code is at `github.com/gnpedroso/radio-tora` (**private**). The VPS reads it with a
**read-only deploy key**.

Before the first push, confirm nothing sensitive is tracked (see `.gitignore`): `.env` files,
`apps/api/data/`, `dist/`, `node_modules/`, `_to_delete/` must be ignored; `*.env.example` and
`.env.*.example` must be included.

### Deploy key (VPS)

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" -C "radio-tora-vps"
cat ~/.ssh/github_deploy.pub
```

GitHub → repo → **Settings → Deploy keys → Add deploy key**: title `VPS São Paulo`, paste the
key, **leave "Allow write access" unchecked**.

```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
chmod 600 ~/.ssh/config
ssh -T git@github.com
# accept only if the fingerprint is GitHub's: SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU
git clone git@github.com:gnpedroso/radio-tora.git ~/radio-tora
```

## 7. API + Caddy (VPS)

Caddy terminates HTTPS (automatic Let's Encrypt certificates) for `api.` and `radio.`, and both
Caddy and the API join AzuraCast's Docker network (`azuracast_default`) to reach the
`azuracast` container directly (no round trip through host ports, which Docker's inter-network
isolation and our firewall could block).

Only **secrets** live on the server. All other settings (domain, CORS, station, intervals,
AutoDJ name) are in `infra/docker-compose.yml` and change through commits.

```bash
cd ~/radio-tora/infra
cp .env.api.example .env.api
cp .env.caddy.example .env.caddy
chmod 600 .env.api .env.caddy
sed -i -e "s/^ADMIN_TOKEN=.*/ADMIN_TOKEN=$(openssl rand -hex 32)/" \
       -e "s/^IP_HASH_SECRET=.*/IP_HASH_SECRET=$(openssl rand -hex 32)/" .env.api
nano .env.caddy     # ACME_EMAIL=<your e-mail> (Let's Encrypt expiry notices)
```

Optional: `DISCORD_WEBHOOK_URL` in `.env.api` (see operations runbook).

If AzuraCast's network has another name, create `infra/.env` with
`AZURACAST_NETWORK=<name>`.

**Wait until DNS resolves** (step 5). Caddy requests certificates on start; without DNS it fails
and retries with back-off. Then run the first deploy:

```bash
getent hosts radio.radiotora.com.br api.radiotora.com.br      # both → VPS IP
~/radio-tora/infra/scripts/deploy.sh
docker compose -f ~/radio-tora/infra/docker-compose.yml exec api bun apps/api/src/db/seed.ts   # initial team
```

`deploy.sh` pulls `main`, builds the API image, starts/updates the containers, reloads Caddy,
waits for the API health check and prunes old images. The build is only slow the first time.

Verify:

```bash
cd ~/radio-tora/infra
docker compose ps                                                     # api (healthy), caddy Up
docker compose logs caddy --tail 50 | grep -iE "certificate obtained|error"
curl -s https://api.radiotora.com.br/health; echo                     # {"ok":true,"db":true,...}
curl -s https://api.radiotora.com.br/now-playing; echo                # song + "online":true
curl -sI https://radio.radiotora.com.br/listen/radio_tora/radio.mp3 | head -1   # 200
```

## 8. AzuraCast settings after HTTPS works

Open `https://radio.radiotora.com.br` (no tunnel needed anymore) and set:

- **Administration → System Settings → Site Base URL**: `https://radio.radiotora.com.br`
- **Prefer Browser URL**: **off**. With it on, AzuraCast builds stream/artwork links from the
  request host; the API calls it internally as `http://azuracast`, so listeners would get
  unusable links. (The API also pins the public stream URL via `STREAM_URL` in the compose file.)
- **Use Web Proxy for Radio**: stays **on**.
- Station → **Edit Station Settings**: station website can be set to `https://www.radiotora.com.br`.

## 9. Website on Vercel

1. vercel.com (personal account) → **Add New → Project** → import `gnpedroso/radio-tora`
   (authorize the Vercel GitHub app for this repository only).
2. **Root Directory: `apps/web`**. `apps/web/vercel.json` sets the framework, installs with Bun
   from the monorepo root (`--frozen-lockfile`), builds, rewrites `/player` and sends the security
   headers (CSP, HSTS, X-Frame-Options...).
3. **Environment Variables** (Production):

   | Name               | Value                                   |
   | ------------------ | --------------------------------------- |
   | `VITE_API_URL`     | `https://api.radiotora.com.br`          |
   | `VITE_HABBO_HOTEL` | `com.br`                                |
   | `VITE_CHRISTMAS`   | `true` (set `false` after the holidays) |

   Everything `VITE_*` is public in the browser: never put secrets there.
4. **Deploy**. The `*.vercel.app` preview will load but cannot talk to the API (CORS only allows
   the real domains). That is expected.
5. **Settings → Domains → Add**: type only `radiotora.com.br`, keep **"Redirect apex domains to
   www (recommended)"** checked, environment **Production** → **Add Domain**. Do not add the
   `www` row yourself; the checkbox creates it (adding both triggers "Domain overlaps another
   row").
6. Vercel then shows the records to create in Registro.br: **A `@` → apex IP** and
   **CNAME `www` → `<hash>.vercel-dns-0xx.com.`**. Create them (step 5) and wait for
   "Valid Configuration" (use the refresh button). Vercel issues the HTTPS certificate itself.
7. Content Security Policy: `apps/web/vercel.json` allows `connect-src https://api.radiotora.com.br`,
   `media-src https://radio.radiotora.com.br` and avatar images from `www.habbo.com.br`. If any
   domain changes, update it there.

## 10. Automatic deploys (GitHub Actions)

After this, every commit on `main` that passes CI is deployed with no manual step:

- **Website** → Vercel (its own GitHub integration).
- **API + Caddy + compose config** → job `deploy` in `.github/workflows/ci.yml`, which runs only on
  pushes to `main` and only after `check` (lint, typecheck, tests, build) and `docker-api`
  (Docker build) succeed. It SSHes into the VPS as `tora` and runs `infra/scripts/deploy.sh`.
  Commits that do not touch the API finish in seconds (cached build, nothing restarts).

The key used by CI is **restricted**: `restrict` disables PTY, port/agent/X11 forwarding, and
`command="..."` forces it to run only the deploy script, whatever the client asks.

### Setup (once)

1. **VPS:**

   ```bash
   ssh-keygen -t ed25519 -f ~/ci_deploy -N "" -C "github-actions-deploy"
   printf 'restrict,command="%s" %s\n' "$HOME/radio-tora/infra/scripts/deploy.sh" "$(cat ~/ci_deploy.pub)" >> ~/.ssh/authorized_keys
   tail -1 ~/.ssh/authorized_keys     # starts with restrict,command="/home/tora/radio-tora/infra/scripts/deploy.sh" ssh-ed25519
   cat ~/ci_deploy                    # copy everything, including BEGIN/END lines
   ```

2. **Mac:** capture and verify the server's host key:

   ```bash
   ssh-keyscan -t ed25519 189.24.38.176 2>/dev/null > /tmp/vps_known_hosts
   ssh-keygen -lf /tmp/vps_known_hosts      # must equal the fingerprint in inventory.md
   cat /tmp/vps_known_hosts
   ```

3. **GitHub** → repo → **Settings → Environments**. Use the existing **`Production`**
   environment (Vercel's integration created it, so "New environment → production" fails with
   "Name has already been taken"). Make sure **Required reviewers is off**. Add three
   **environment secrets**:

   | Secret            | Value                                |
   | ----------------- | ------------------------------------ |
   | `VPS_HOST`        | VPS IP                               |
   | `VPS_SSH_KEY`     | content of `~/ci_deploy`             |
   | `VPS_KNOWN_HOSTS` | the line from `/tmp/vps_known_hosts` |

4. **VPS:** delete the private key; it only needs to exist in GitHub:

   ```bash
   rm ~/ci_deploy ~/ci_deploy.pub
   ```

Without these secrets the `deploy` job prints a notice and is skipped (CI stays green).

Test: push any small commit to `main` and watch **Actions** → CI → `deploy`.

## 11. Final checklist

- [ ] `https://radiotora.com.br` redirects to `https://www.radiotora.com.br`, plays audio, shows
      the current song, schedule and team.
- [ ] `https://www.radiotora.com.br/player` opens the pop-up player.
- [ ] A test letter ("cartinha") is accepted, shows up in the ranking and in
      `GET /admin/letters` (and in Discord, if configured).
- [ ] `curl -I https://api.radiotora.com.br/health` shows `strict-transport-security`.
- [ ] From outside the VPS, `http://<IP>:8080` and `http://<IP>:8000/radio.mp3` do **not** answer.
- [ ] `ssh root@<IP>` is refused; password logins are refused.
- [ ] A push to `main` deploys automatically (Actions → `deploy` green).
- [ ] Daily backup cron installed and one restore tested (operations runbook).
- [ ] AzuraCast admin and Registro.br accounts have 2FA.
- [ ] Headers checked at https://securityheaders.com for the site and the API.
