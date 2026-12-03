# Operations runbook

Day-to-day tasks and troubleshooting for the production environment. Values are in
[inventory.md](inventory.md); first-time setup is in [deployment.md](deployment.md).

All server commands run as `tora` (`ssh radio-tora`). Compose commands run from
`~/radio-tora/infra`.

## Quick reference

| Task                             | Command / place                                                                              |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| Connect to the server            | `ssh radio-tora` (Mac)                                                                       |
| Open the AzuraCast panel         | `https://radio.radiotora.com.br` (or `http://localhost:8080` while `ssh radio-tora` is open) |
| Deploy the latest `main` by hand | `~/radio-tora/infra/scripts/deploy.sh`                                                       |
| Container status                 | `docker compose ps`                                                                          |
| API logs                         | `docker compose logs -f --tail 100 api`                                                      |
| Caddy logs                       | `docker compose logs -f --tail 100 caddy`                                                    |
| AzuraCast logs                   | `cd /var/azuracast && sudo docker compose logs -f --tail 100`                                |
| Health                           | `curl -s https://api.radiotora.com.br/health`                                                |
| Update AzuraCast                 | `cd /var/azuracast && sudo ./docker.sh update`                                               |
| Backup the database now          | `~/radio-tora/infra/scripts/backup.sh`                                                       |

## What happens on a change

| You change                                                        | What happens                                                | Your action                                                       |
| ----------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------- |
| Website (`apps/web`)                                              | Vercel builds and publishes on push to `main`               | none                                                              |
| API, shared code, `infra/*` (compose, Caddyfile, scripts)         | CI runs; if green, job `deploy` runs `deploy.sh` on the VPS | none                                                              |
| Non-secret config (domain, CORS, station, intervals, AutoDJ name) | Edit `infra/docker-compose.yml`, commit → auto-deploy       | none                                                              |
| Secrets (`infra/.env.api`, `infra/.env.caddy`)                    | Not in git                                                  | Edit on the VPS, then `docker compose up -d`                      |
| Schedule, playlists, DJs                                          | Live in AzuraCast                                           | Edit in the AzuraCast panel; the site picks it up within 5 min    |
| Team list and upcoming events on the site                         | Stored in the API database                                  | Backoffice → **Equipe** / **Eventos** (admins); live within 1 min |
| Christmas theme                                                   | Vercel env var `VITE_CHRISTMAS`                             | Change in Vercel → redeploy                                       |

`docker compose up -d` only recreates containers whose configuration changed. A server reboot
needs nothing: every container uses `restart: unless-stopped`.

## Deploys

- Automatic: push to `main` → Actions → **CI** → `check` → `docker-api` → `deploy`.
- Manual (same thing): `~/radio-tora/infra/scripts/deploy.sh`.
- `deploy.sh` holds a lock (`/tmp/radio-tora-deploy.lock`), so two deploys never overlap.
- It fails (non-zero exit, logs printed) if the API is not healthy within ~90 s. The previous
  container is already replaced at that point: fix forward (revert the commit and push) or check
  logs.
- Roll back: `git revert <commit>` and push. Avoid editing files on the server: `deploy.sh` uses
  `git merge --ff-only` and stops if the working tree diverged.
- Disable automatic deploys: delete the line ending in `github-actions-deploy` from
  `~/.ssh/authorized_keys` on the VPS (the job will then fail at SSH; manual deploys keep working).

## AzuraCast

### Update

```bash
cd /var/azuracast && sudo ./docker.sh update
```

Do it outside live shows. Updates are manual on purpose (web-based updates are disabled).

### Add a DJ (locutor)

1. Station → **Streamers/DJs** → enable (port **8005**) → **Add Streamer**.
2. **Username = the DJ's Habbo nick** (exact spelling): the site shows it as presenter and loads
   the Habbo avatar. Password: generate one and send it privately.
3. Optional: schedule the DJ's slots in the streamer's **Schedule** tab; they appear in the site's
   "Programação de hoje".
4. DJ software (BUTT/Mixxx): server `radio.radiotora.com.br`, port `8005`, type Icecast,
   mount `/`, the streamer's username and password.

Remove access: disable or delete the streamer.

### Panel accounts for helpers

Only for people who manage media/playlists/schedule: **Administration → Users** with a role that
has station-level permissions only. Never share the admin account.

### Playlists and schedule

The website's schedule comes from **AzuraCast only** (`/api/station/radio_tora/schedule`):

- AutoDJ blocks: Playlists → edit → **Schedule** tab.
- Live shows: Streamers/DJs → streamer → **Schedule** tab. Give it a show title (e.g.
  "Serra Natalina"); it becomes the "Programa" on the site while that slot is live.

### Media metadata

The site shows the song's **title** and **artist** tags. Fix them in Media → Music Files → Edit.
Files missing from every playlist are never played.

### Public pages

On for now. To keep only the Rádio Tora website public: turn off the station's public pages,
then confirm `curl https://api.radiotora.com.br/now-playing` and `/schedule/today` still return
data. If they stop working, turn public pages back on.

## Secrets

### Rotate `ADMIN_TOKEN` or `IP_HASH_SECRET`

```bash
cd ~/radio-tora/infra
sed -i "s/^ADMIN_TOKEN=.*/ADMIN_TOKEN=$(openssl rand -hex 32)/" .env.api
docker compose up -d
```

Read the current token when you need it: `grep ^ADMIN_TOKEN .env.api` (do not paste it anywhere
public). Rotating `IP_HASH_SECRET` only resets the anti-abuse history.

### Enable Discord notifications for letters

1. Create a **private** channel (e.g. `#cartinhas`) visible only to the team.
2. Channel settings → Integrations → Webhooks → New webhook → Copy URL.
3. Put it in `DISCORD_WEBHOOK_URL=` in `infra/.env.api`, then `docker compose up -d`.
4. Logs show `discord_enabled` on start. If the URL leaks, delete the webhook in Discord and
   create a new one.

### Rotate the Discord login secret

Discord Developer Portal → your app → **OAuth2** → **Reset Secret**. Put the new value in
`DISCORD_CLIENT_SECRET=` in `infra/.env.api`, then `docker compose up -d`. Sessions stay valid.

### If a secret leaks

| Leaked                                  | Do                                                                                                       |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `ADMIN_TOKEN`                           | Rotate (above); review `/admin/letters` and the team list                                                |
| Discord webhook                         | Delete it in Discord, create a new one, update `.env.api`                                                |
| `DISCORD_CLIENT_SECRET`                 | Reset it (above), then [end every session](#end-every-backoffice-session)                                |
| CI deploy key (`VPS_SSH_KEY`)           | Remove its line from `~/.ssh/authorized_keys`, redo [deployment §10](deployment.md#10-automatic-deploys) |
| VPS deploy key (`~/.ssh/github_deploy`) | Delete it in GitHub → Deploy keys, create a new one                                                      |
| Operator key `~/.ssh/radio_tora`        | Log in from the Hostinger console, replace the key in `/home/tora/.ssh/authorized_keys`                  |

## Backoffice

`https://www.radiotora.com.br/backoffice`. Login with Discord. **Admin**: letters, access
management (and later events and team). **Locutor**: letters only.

### Give someone access

1. Admin: **Acessos** → **Convidar Locutor** (or **Convidar Admin**) → **Copiar**. The link is
   shown only once; it works once, for 24 hours.
2. Send the link to the person (Discord, WhatsApp…).
3. They open it → **Aceitar com Discord** → type their **Habbo nick** (checked in Habbo). From
   then on they just go to `/backoffice` and log in with Discord. **Meu nick** changes it.

A link that was not used yet can be cancelled in **Convites abertos**. Someone whose access was
removed can get it back with **Devolver acesso** or a new invite.

### Remove access or change a role

**Acessos** → **Remover acesso** (ends their sessions at once) or **Tornar Admin / Tornar
Locutor** (applies on their next click). Nobody can change their own access.

### Website team and events

Admins: **Equipe** adds, edits, reorders (↑ ↓) and removes the people shown in the site's
"Equipe" block (nick checked in Habbo). The optional **Programa** is shown in "no ar agora"
while that person is live: the AzuraCast streamer **Display Name** must be the same Habbo nick.
Without it, the program comes from the AzuraCast schedule, or "Ao vivo".

**Eventos** adds, edits and deletes the events shown in "Próximos eventos"; an event disappears from the site the day after its date. Changes show up on
the site within a minute.

### Change the AutoDJ avatar (lumberjack)

The AutoDJ is drawn from an outfit recipe, not an account. Dress a character in the hotel, reload,
then copy its `figureString` (`curl -s "https://www.habbo.com.br/api/public/users?name=<nick>"`,
encode `:` as `%3A`) into `autoDjFigure` in `apps/web/src/lib/config.ts` and push.

### Top supporters and job applications

**Apoiadores** (admins): register each person's total support in Habbo coins (nick checked in
Habbo). When someone supports again, **Editar** and update the total. The site shows only the
top 10 by position and nick; amounts stay in the backoffice; people with 0 coins are hidden.

**Candidaturas** (admins): applications sent through "Venha trabalhar conosco". Mark as **Lida**
or **Arquivar**, or delete. They are deleted automatically after 90 days.

### Lost admin access

Ids in `BOOTSTRAP_ADMIN_DISCORD_IDS` (`infra/.env.api`) are always admins. Add the owner's Discord
user id there (Discord → Settings → Advanced → Developer Mode; right-click your name → Copy User
ID), run `docker compose up -d`, and log in again.

### End every backoffice session

```bash
cd ~/radio-tora/infra
docker compose exec api bun -e "const {Database}=require('bun:sqlite');console.log(new Database('/data/radio-tora.sqlite').query('DELETE FROM sessions').run().changes)"
```

## Moderation from the terminal (emergency)

The backoffice is the normal way. Without it:

```bash
TOKEN=$(grep ^ADMIN_TOKEN ~/radio-tora/infra/.env.api | cut -d= -f2)
curl -s -H "Authorization: Bearer $TOKEN" "https://api.radiotora.com.br/admin/letters?status=new"
curl -s -X PATCH -H "Authorization: Bearer $TOKEN" -H "content-type: application/json" \
  -d '{"status":"rejected"}' https://api.radiotora.com.br/admin/letters/123
```

Letters older than
`LETTER_RETENTION_DAYS` (90) are deleted automatically.

## Backups

### Install the daily backup (once)

`crontab -e` as `tora`:

```
15 4 * * * /home/tora/radio-tora/infra/scripts/backup.sh >> /home/tora/backup.log 2>&1
```

It writes `~/backups/radio-tora/radio-tora_<date>.sqlite.gz` and keeps 14 days. Copy the folder
off the server from time to time (Mac): `scp -r radio-tora:backups/radio-tora ~/radio-tora-backups`.

AzuraCast has its own backups: **Administration → Backups** (schedule them; exclude media to save
disk, the music files are kept elsewhere).

### Restore the API database

```bash
cd ~/radio-tora/infra
gunzip -k ~/backups/radio-tora/radio-tora_YYYY-MM-DD_HHMM.sqlite.gz
docker compose stop api
docker compose cp ~/backups/radio-tora/radio-tora_YYYY-MM-DD_HHMM.sqlite api:/data/radio-tora.sqlite
docker compose start api
curl -s https://api.radiotora.com.br/health
```

Stopping the API closes SQLite cleanly, so there are no leftover `-wal`/`-shm` files to worry
about. Test a restore at least once after setting up backups.

## Capacity and costs

The VPS (Hostinger KVM 1: 1 vCPU, 4 GB RAM, 50 GB NVMe, 4 TB transfer/month) has a fixed price.
Going over the transfer allowance is not billed: the link is slowed down. So the goal is to stay
well inside the limits.

**Transfer.** Audio is almost all of it. Per listener: 128 kbps ≈ 58 MB/hour, 192 kbps ≈
86 MB/hour. 4 TB covers about 95 listeners connected 24/7 for a month at 128 kbps (about 63 at
192 kbps); 50 at all times would use ~2.1 TB (128) or ~3.2 TB (192). The station started at
192 kbps; 128 kbps is recommended (Broadcasting → Mount Points → mount → AutoDJ → bitrate). Keep a
listener cap in AzuraCast (station → **Profile** → **Edit Profile** → **Broadcasting** →
**Maximum Listeners**: `80`; save and restart broadcasting)
and check usage in the Hostinger panel (VPS → **Overview** → bandwidth).

**Memory and disk.** AzuraCast is the largest user (about 1–1.5 GB). The API is capped at
256 MB and Caddy at 128 MB in `infra/docker-compose.yml`. Logs rotate (3 × 10 MB per container);
deploys prune old images and build cache older than a week. Check:

```bash
free -h                                   # memory: "available" should stay above ~1 GB
df -h /                                   # disk: keep at least 10 GB free
docker stats --no-stream                  # memory per container
docker system df                          # images, volumes and build cache
```

**AzuraCast settings that save resources** (Administration → System Settings):

- **Listener Analytics Collection:** `Limited` (or `None`).
- **Days of Playback History to Keep:** `30`.
- **Automated backups** (Administration → Backups): exclude media; keep 2–3.

**Website and CI.** Vercel's free plan serves the static site (avatars come straight from
Habbo, the audio from the VPS). GitHub Actions minutes for private repositories are limited
per month; each push uses about 2 minutes.

## Server maintenance

- Security updates are installed automatically (`unattended-upgrades`). Reboot when
  `/var/run/reboot-required` exists: `sudo reboot` (everything comes back on its own).
- Disk: `df -h /` and `docker system df`. Music is the main consumer (~5–10 MB per song).
- Banned IPs (fail2ban): `sudo fail2ban-client status sshd`.
- Firewall: `sudo ufw status` and `sudo iptables -L RADIO_TORA -n`.
- Scale up: Hostinger panel → upgrade KVM 1 → KVM 2 (no reinstall).

## Local development

See [local-development.md](local-development.md).

## Troubleshooting

| Symptom                                                            | Likely cause                                                    | Fix                                                                                                                                                                                                                           |
| ------------------------------------------------------------------ | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/listen/radio_tora/radio.mp3` → AzuraCast "Not found" page        | Station short name differs (e.g. `rádio_tora`) or web proxy off | Check `curl -s http://127.0.0.1:8080/api/stations` (shortcode/listen_url); set URL stub to `radio_tora`; enable "Use Web Proxy for Radio"                                                                                     |
| Same, and Icecast `curl -sI http://127.0.0.1:8000/radio.mp3` fails | Station stopped or AutoDJ has nothing to play                   | Start the station; add media to an active playlist                                                                                                                                                                            |
| `/api/nowplaying` returns `[]`                                     | Station not started yet / first sync not done                   | Start it, wait ~1 min                                                                                                                                                                                                         |
| API container restarts, logs say `Invalid configuration`           | Bad or example value in `.env.api`                              | Fix the listed variables; secrets must be 32+ chars and not the `change-me...` example                                                                                                                                        |
| Site shows "fora do ar"                                            | API cannot reach AzuraCast                                      | Run `docker compose logs api --tail 50`; check that `docker network ls` lists `azuracast_default`, the AzuraCast container is up and `AZURACAST_URL` uses the port set in `/var/azuracast/.env` (`AZURACAST_HTTP_PORT`, 8080) |
| Site loads but no song / CORS error in browser console             | Site domain not in `CORS_ORIGINS`, or wrong `VITE_API_URL`      | Fix `infra/docker-compose.yml` or the Vercel env var                                                                                                                                                                          |
| Caddy: no certificate                                              | DNS not pointing to the VPS yet, or port 80/443 blocked         | `dig +short api.radiotora.com.br`; wait for DNS; `docker compose restart caddy`                                                                                                                                               |
| Vercel: "Invalid Configuration"                                    | DNS records missing or not published yet                        | Compare the zone with Vercel → Domains; check `dig +short @a.sec.dns.br radiotora.com.br`                                                                                                                                     |
| `ssh radio-tora`: "Could not resolve hostname"                     | Alias missing in `~/.ssh/config`                                | Add the `Host radio-tora` block (deployment §2)                                                                                                                                                                               |
| `ssh`: "bind: Address already in use"                              | Another tunnel already uses local port 8080                     | Close the other session; the SSH login itself still works                                                                                                                                                                     |
| `bun install` hits the corporate registry                          | `~/.npmrc` overrides                                            | The repo's `bunfig.toml`/`.npmrc` force the public registry; run commands from the repo root                                                                                                                                  |
| `deploy` job "skipped"/notice                                      | Secrets not configured                                          | deployment §10                                                                                                                                                                                                                |
| `deploy` job: "Host key verification failed"                       | Server host key changed (reinstall) or wrong `VPS_KNOWN_HOSTS`  | Re-run the `ssh-keyscan` step and verify the fingerprint                                                                                                                                                                      |
