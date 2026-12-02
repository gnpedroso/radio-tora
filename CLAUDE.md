# CLAUDE.md — Rádio Tora

Guide for anyone (human or AI) working in this repository. Read it before changing anything.

## What it is

**Rádio Tora** is a fan web radio for Habbo Hotel Brazil, tied to the carpentry room.
Small audience (up to ~50 concurrent listeners). Priorities, in this order:
**security → simplicity → low cost → faithful to the design**.

Look: theme "A4 · Natal na Carpintaria": pixel-art wood, black Habbo-style windows with white
borders, snow, string lights and a red ribbon. The Christmas layer is toggled by `VITE_CHRISTMAS`.

## Architecture

```
Vercel (free)                        VPS in Brazil (São Paulo, Ubuntu 24.04, 4 GB)
┌───────────────────┐  HTTPS / SSE   ┌───────────────────────────────────────────────┐
│ apps/web          │ ─────────────► │ Caddy :80/:443 (automatic HTTPS)              │
│ React + Vite + TS │                │  ├─ api.<domain>   → apps/api (Bun + Hono)    │
│ site + /player    │                │  │                    └─ SQLite (volume)       │
└───────────────────┘                │  └─ radio.<domain> → AzuraCast (Docker net)    │
         │      audio (stream)       │       Icecast + AutoDJ (Liquidsoap) + panel   │
         └─────────────────────────► │  Live DJ input: port 8005 (BUTT/Mixxx)        │
                                     └───────────────────────────────────────────────┘
```

- **Audio:** AzuraCast (open source), installed with the official installer in `/var/azuracast`,
  ports 8080/8443 closed to the internet (SSH tunnel only). Caddy and the API join AzuraCast's
  Docker network (`azuracast_default`) and talk to the `azuracast:8080` container directly (AzuraCast listens
  on `AZURACAST_HTTP_PORT` inside its container).
  Listeners play `https://radio.<domain>/listen/radio_tora/radio.mp3`.
- **API** (`apps/api`): Bun + Hono. Caches AzuraCast's now-playing (one request every 10 s) and
  schedule (every 5 min) regardless of listener count, and pushes now-playing in real time over
  SSE. Stores letters ("cartinhas") and the team in SQLite and, if configured, posts each letter
  to a private Discord channel (webhook).
- **AzuraCast is the source of truth for the schedule.** Scheduled playlists (AutoDJ) and DJ
  slots are edited in the AzuraCast panel; the site only reads them. There is no schedule table.
- **No login on the website** ("lean path"): the team reads letters in Discord and
  broadcasts/schedules in AzuraCast, which has its own accounts.
- **Website** (`apps/web`): React 19 + Vite + TanStack Query on Vercel. Two screens: `/` (site)
  and `/player` (pop-up to keep open next to the Habbo client).
- **Contracts** (`packages/shared`): Zod schemas and types used by both web and API. Any change
  to an API shape starts here.

Real values (domains, IP, ports, names): [docs/inventory.md](docs/inventory.md).
Why things are this way: [docs/decisions.md](docs/decisions.md).

### Folder layout

```
apps/
  api/
    src/
      index.ts            # starts the server, jobs (retention purge), graceful shutdown
      app.ts              # builds the Hono app: security middleware + routes (testable)
      env.ts              # environment validation (fails fast)
      db/                 # client.ts (SQLite + migrations), migrations.ts, seed.ts, seed-data.ts
      lib/                # azuracast (safe fetch), auth, rate-limit, client-ip, crypto, errors, logger, time
      modules/<resource>/ # repository.ts (SQL) → service.ts (rules) → routes.ts (HTTP)
        now-playing/      # cache + SSE
        schedule/         # AzuraCast schedule (5-min cache)
        letters/          # letters + discord.ts (webhook)
        team/  admin/  health/
    tests/                # bun test (app.request, in-memory SQLite)
    Dockerfile
  web/
    src/
      api/                # client.ts (fetch + Zod validation), hooks.ts (TanStack Query + SSE)
      player/             # AudioProvider: a single <audio> for the whole site
      components/         # Window (Habbo window), NowPlayingCard, LetterForm, Blocks, ...
      routes/             # Home (/) and PopupPlayer (/player)
      content/events.ts   # upcoming events (edit + push to publish)
      lib/                # config, safe storage, time
      styles/theme.css    # color tokens + all styles (A4 theme)
    vercel.json           # security headers (CSP etc.), /player rewrite, install/build commands
packages/shared/src/      # schemas.ts (contracts), habbo.ts (nick rules, avatar URL)
infra/
  docker-compose.yml      # production API + Caddy (non-secret config lives here)
  caddy/Caddyfile         # HTTPS reverse proxy for api. and radio. (folder is mounted, not the file)
  scripts/                # setup-server.sh, deploy.sh, backup.sh
  local/                  # local AzuraCast for testing (ports bound to 127.0.0.1)
docs/                     # inventory, deployment, operations, local dev, security, API, decisions, roadmap
```

### Main flows

- **Now playing:** `NowPlayingService` calls `GET {AZURACAST_URL}/api/nowplaying/{station}` →
  normalizes to `NowPlaying` (shared schema) → keeps it in memory → notifies subscribers. The site
  opens `EventSource(/now-playing/stream)`; if that fails it polls `/now-playing` every 15 s.
- **Letter:** form → `POST /letters` → Zod validation (shared) → anti-abuse rules
  (`LettersService`) → SQLite → `DiscordNotifier` queue (if `DISCORD_WEBHOOK_URL` is set). A
  Discord failure never affects the sender. Cooldown: one letter per nick and per connection
  (IP HMAC) every `LETTER_COOLDOWN_SECONDS` (5 min, in `packages/shared`); the site shows a countdown. Moderation via `/admin/letters` (token, from the terminal).
- **Schedule:** `ScheduleService` reads `GET {AZURACAST_URL}/api/station/{station}/schedule`,
  caches it for 5 min and returns today's items in `America/Sao_Paulo`. The item on air names the
  show in now-playing. `streamer` items = live DJ; `playlist` items = AutoDJ.

## Commands

```bash
bun install                 # at the root (workspaces)
bun run dev                 # API (:3000) + web (:5173)
bun run dev:api | dev:web   # separately
bun --cwd apps/api run seed # initial team (only if empty)
bun run check               # lint + typecheck + tests + build (run before every commit)
bun run format              # Biome format + organize imports
```

Local setup details: [docs/local-development.md](docs/local-development.md). Without
`AZURACAST_URL` the API runs normally (radio off-air, empty schedule). Without
`DISCORD_WEBHOOK_URL` letters stay in the database only.

## Deploying

Everything is automatic from `main`: website → Vercel; API + Caddy + compose config → CI job
`deploy` (SSH with a key restricted to `infra/scripts/deploy.sh`), only after lint, typecheck,
tests and builds pass. Non-secret config lives in `infra/docker-compose.yml` (git); only secrets
live on the server (`infra/.env.api`, `infra/.env.caddy`). See
[docs/deployment.md](docs/deployment.md) and [docs/operations.md](docs/operations.md).

## Conventions

- **Language:** documentation, comments, scripts, commit messages and test names in **English**.
  Website text and API error messages in **Brazilian Portuguese**, in the radio's light tone
  ("lenhador").
- **Registry:** always install from the public npm registry (`bunfig.toml` and `.npmrc`), even
  on machines with a corporate registry. `bun.lock` must not contain private registry URLs. Never
  put tokens in those files.
- **Strict TypeScript** everywhere. No `any` (Biome blocks it).
- **Contract first:** new field/route → schema in `packages/shared` → API → web.
- **Layered API:** `routes` only translate HTTP; business rules in `service`; SQL only in
  `repository`. Routes receive dependencies as parameters (no global state imports).
- **SQL always parameterized** (`$name`). Never concatenate user input into SQL.
- **Migrations:** only append to `db/migrations.ts`. Never edit one that was applied.
- **Errors:** throw `HttpError(status, friendly Portuguese message)`. The global handler never
  returns stack traces.
- **Web:** server data only through hooks in `api/hooks.ts`; every response validated with Zod;
  no `dangerouslySetInnerHTML`; styles in `styles/theme.css`, reusing the tokens.
- **Tests:** every security/anti-abuse rule has a test in `apps/api/tests`.
- **Docs:** when you change infrastructure, settings or procedures, update
  `docs/inventory.md`, `docs/deployment.md` / `docs/operations.md`, and add an entry to
  `docs/decisions.md` if a decision changed.

## Security (non-negotiable)

Details and rationale: [docs/security.md](docs/security.md). Summary:

1. **Secrets** only in `.env` files (git-ignored). The API refuses weak or example secrets.
2. **Nothing sensitive in the browser:** the internal AzuraCast URL, `ADMIN_TOKEN` and
   `DISCORD_WEBHOOK_URL` never go into `VITE_*` (all `VITE_*` values are public).
3. **Validate twice:** the web validates to help users; the API validates because the web is
   not trusted. Size limits on every field; 4 KB max body for letters.
4. **Anti-abuse:** per-IP limits (global, letters, admin), per-nick limit, duplicate block,
   honeypot, no links in song/message. Limits are generous because of Brazilian CGNAT.
5. **LGPD:** never store IPs, only an HMAC (`IP_HASH_SECRET`). Letters deleted after
   `LETTER_RETENTION_DAYS`. Logs contain no IPs and no letter content.
6. **Headers:** strict CSP on the site (`vercel.json`) and the API (`default-src 'none'`), HSTS,
   nosniff, no framing. CORS only for `CORS_ORIGINS` (never `*`).
7. **Infra:** the API publishes no port (only Caddy reaches it); container non-root, read-only,
   no capabilities. AzuraCast internal ports blocked from outside (`DOCKER-USER`). SSH key-only,
   fail2ban, unattended upgrades.
8. **Admin:** bearer token compared in constant time, rate-limited, failures logged; optionally
   restricted by IP in the `Caddyfile`. No admin UI on the website.
9. **Discord:** only the API calls the webhook; `allowed_mentions` empty and markdown/mentions
   escaped (no `@everyone` through letters); queued sends with timeouts.
10. **Deploys:** the CI key can only run `deploy.sh`; the VPS identity is pinned; deploys only
    from `main` after CI passes.

If you touch any of the above, update `docs/security.md` and the tests.

## Status

**Done:** A4 website, live player + pop-up, letters (database + Discord, with cooldown), upcoming events, schedule from
AzuraCast, team, infrastructure, automatic deploys, documentation.

**Decided for now:** no login on the website, no daily gift. Next ideas in
[docs/roadmap.md](docs/roadmap.md).
