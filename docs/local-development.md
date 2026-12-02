# Local development

## Requirements

- [Bun](https://bun.sh) 1.4+ (runs the workspaces, the API and the tests).
- Node is not required (Vite is started through Bun; its CLI runs on Node if installed, which is fine).
- Optional: Docker (Colima on macOS) for a local AzuraCast.

## Package registry (corporate machines)

The repository always installs from the **public npm registry**, even on machines whose
`~/.npmrc` points to a corporate registry (e.g. JFrog):

- `bunfig.toml` → `[install] registry = "https://registry.npmjs.org/"` (Bun)
- `.npmrc` → `registry=https://registry.npmjs.org/` (npm/npx)

This keeps `bun.lock` free of private registry URLs (Vercel and CI could not install them, and
they would leak internal hostnames). Check with `grep -c jfrog bun.lock` → `0`. Never put tokens
in these files. If the corporate network blocks `registry.npmjs.org`, install from another
network.

## First run

```bash
bun install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env

# replace the example secrets (the API refuses to start with them)
sed -i '' \
  -e "s/^ADMIN_TOKEN=.*/ADMIN_TOKEN=$(openssl rand -hex 32)/" \
  -e "s/^IP_HASH_SECRET=.*/IP_HASH_SECRET=$(openssl rand -hex 32)/" \
  apps/api/.env                     # on Linux use: sed -i (without '')

(cd apps/api && bun run seed)    # initial team (only if the table is empty)
bun run dev                         # API on :3000 + website on :5173
```

Open http://localhost:5173. Without `AZURACAST_URL` the API runs normally: the radio shows as
off-air and the schedule is empty.

`bun --watch` restarts the API when **code** changes, not when `.env` changes: stop
(`Ctrl+C`) and run `bun run dev` again after editing `.env`.

## Backoffice locally

Open http://localhost:5173/backoffice. Without a Discord app, use the test login: add
`AUTH_DEV_LOGIN=true` to `apps/api/.env` and restart `bun run dev`; the login screen then shows
links to enter as **admin** or **locutor** (fake accounts in your local database), and an invite
page shows "aceitar sem Discord" to test invite links as a brand-new person. The API refuses to start in production with this flag.

To test the real Discord login locally, create a separate Discord app (or add the redirect
`http://localhost:3000/auth/discord/callback` to a test app) and fill `DISCORD_CLIENT_ID`,
`DISCORD_CLIENT_SECRET` and `BOOTSTRAP_ADMIN_DISCORD_IDS` in `apps/api/.env`.

## How the dev servers work

`bun run dev` (root) runs `bun run --filter '@radio-tora/api' --filter '@radio-tora/web' dev`:

- **API**: `bun --watch src/index.ts` → `Bun.serve()` on port 3000.
- **Web**: `vite` → Vite dev server on port 5173 (on-the-fly TS/JSX transform, native ES modules,
  HMR over WebSocket). The `vite` binary has a Node shebang, so Bun runs it with Node if available.

Separate: `bun run dev:api`, `bun run dev:web`.

In production there is no Bun/Node serving the website: `vite build` produces static files in
`apps/web/dist`, served by Vercel's CDN. Bun only runs the API (Docker on the VPS).

## Commands

| Command                           | What                                                       |
| --------------------------------- | ---------------------------------------------------------- |
| `bun run dev`                     | API + web                                                  |
| `bun run check`                   | lint + typecheck + tests + build (run before every commit) |
| `bun run test`                    | API tests (`bun test`, in-memory SQLite)                   |
| `bun run typecheck`               | TypeScript in all workspaces                               |
| `bun run lint` / `bun run format` | Biome check / fix + organize imports                       |
| `bun run build`                   | website production build                                   |

## Option A: use the production AzuraCast through the SSH tunnel

Fastest way to see real songs locally. With `ssh radio-tora` open (the alias has
`LocalForward 8080 127.0.0.1:8080`), set in `apps/api/.env`:

```bash
AZURACAST_URL=http://localhost:8080
AZURACAST_STATION=radio_tora
STREAM_URL=
NOW_PLAYING_INTERVAL_MS=5000
```

Restart `bun run dev`. Checks:

```bash
curl -s http://localhost:8080/api/nowplaying/radio_tora | head -c 300; echo   # AzuraCast via tunnel
curl -s http://localhost:3000/now-playing; echo                                # our API
```

## Option B: AzuraCast on your machine

`infra/local/` contains a minimal compose file based on AzuraCast's official sample, with every
port bound to `127.0.0.1` (nothing exposed to the network, important on a company laptop).

### Docker on macOS

Prefer **Colima** (free, open source). Docker Desktop needs a paid license in larger companies.

```bash
docker --version                     # already installed? skip
brew install colima docker docker-compose
mkdir -p ~/.docker/cli-plugins
ln -sfn "$(brew --prefix)/opt/docker-compose/bin/docker-compose" ~/.docker/cli-plugins/docker-compose
colima start --cpu 2 --memory 4 --disk 30
```

### Start

```bash
cd infra/local
docker compose up -d
docker compose logs -f                # first start takes a few minutes
```

Open http://localhost:8080 and configure it like production (see
[deployment.md §4](deployment.md#4-azuracast)): admin account, base URL
`http://localhost:8080`, **Use Web Proxy for Radio** on, station short name **`radio_tora`**,
media in an active playlist, start the station. Then use the same `apps/api/.env` as Option A.
(Do not run Option A and B at the same time: both use local port 8080.)

Live DJ test: create a streamer, connect BUTT to `localhost:8005`, Icecast, mount `/`.

### Stop / reset

```bash
docker compose stop        # stop, keep everything
docker compose down        # remove the container, keep media and settings
docker compose down -v     # delete everything
colima stop
```

## Project conventions

See [CLAUDE.md](../CLAUDE.md) (architecture, layers, security rules, conventions).
