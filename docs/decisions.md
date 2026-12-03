# Decision log

Why things are the way they are. Each entry: the decision, the alternatives considered and the
reason. Add new entries at the end; when a decision changes, add a new entry that replaces it.

## 2026-12-01: initial build

### D1. Visual direction: "A4 · Natal na Carpintaria"

- **Decision:** classic Habbo look (black windows with white borders, pixel fonts) on pixel-art
  wood, with a Christmas edition (snow, lights, red ribbon, countdown).
- **Considered:** A (classic planks), A2 (stone & beam), A3 (wooden plaques), B (wooden radio
  widget), C (night forest, mobile).
- **Why:** closest to the carpentry room and the season. Mockups live in the "Rádio Tora —
  Mockups" design canvas. The Christmas layer is switchable (`VITE_CHRISTMAS`).

### D2. Audio stack: AzuraCast

- **Decision:** self-hosted AzuraCast (Icecast + Liquidsoap AutoDJ + web panel + DJ accounts +
  scheduling + public API).
- **Considered:** plain Icecast or SHOUTcast (only redistribute audio; no AutoDJ, panel,
  schedule or now-playing API), hosted radio providers, free hosted services with ads.
- **Why:** everything a small radio needs in one open-source package; the only cost is the VPS.

### D3. Hosting in Brazil

- **Decision:** VPS in São Paulo.
- **Why:** Habbo BR audience → low latency for listeners and DJs.

### D4. VPS: Hostinger KVM 1, Ubuntu 24.04

- **Decision:** 1 vCPU / 4 GB / 50 GB NVMe / 4 TB, Ubuntu 24.04 LTS.
- **Considered:** Hostinger KVM 2 (8 GB; more headroom, more cost), Vultr São Paulo (hourly
  billing, good for a trial), Oracle Always Free (capacity errors and 2026 limit changes made it
  unreliable for 24/7), Ubuntu 26.04 (longer support, but AzuraCast images still targeted 24.04).
- **Why:** 4 GB is AzuraCast's recommendation; ≤ 50 listeners fit 1 vCPU and 4 TB; upgradeable
  in place. 24.04 has security support until 2029.

### D5. Monorepo: React (Vercel) + Bun/Hono API + shared Zod contracts

- **Decision:** `apps/web` (React 19 + Vite + TanStack Query), `apps/api` (Bun + Hono + SQLite),
  `packages/shared` (schemas used by both).
- **Why:** one source of truth for API shapes; static site on a free CDN; tiny API.

### D6. Own backend on the VPS instead of Supabase

- **Decision:** Bun API + SQLite on the same VPS.
- **Considered:** Supabase (free tier pauses inactive projects after a week; Pro costs more than
  the whole VPS), Firebase.
- **Why:** zero extra cost, full control, more than enough for this load.

### D7. Hono (not Elysia)

- **Why:** mature, portable, small; good middleware for security headers, CORS, body limits, SSE.

### D8. Lean path: no login on the website

- **Decision:** no accounts or admin UI on the site. The team reads letters in Discord and
  broadcasts/schedules in AzuraCast (which has its own logins). Admin operations use a bearer
  token from the terminal.
- **Considered:** an own "painel dos locutores" with sessions (designed: HttpOnly cookies,
  argon2id, roles, audit), Discord OAuth.
- **Why:** less code and less attack surface for a small team. Can be added later.
- **Note:** the admin token is never exposed to the browser.

### D9. Schedule comes from AzuraCast

- **Decision:** the website reads AzuraCast's public schedule API (5-minute cache); no schedule
  table of our own (dropped in migration 2).
- **Why:** one place to edit the schedule.

### D10. Letters: stored in our database, optionally forwarded to Discord

- **Decision:** letters are free text (song + message), saved in SQLite and posted to a private
  Discord channel through a server-side webhook.
- **Considered:** AzuraCast's request queue (only accepts songs already in the library).
- **Why:** free-text requests and greetings are the point of the feature.

### D11. No daily gift (for now)

- The "Presente diário" block was removed from the design and code.

### D12. Caddy in front of everything

- **Decision:** Caddy on 80/443 with automatic HTTPS for `api.` and `radio.`; AzuraCast moved to
  8080/8443 (closed to the internet).
- **Why:** automatic certificates, simple config, one public entry point.

### D13. Caddy and API join AzuraCast's Docker network

- **Decision:** connect to `azuracast_default` and call `azuracast:8080` (the container listens on
  `AZURACAST_HTTP_PORT`, which the installer sets to 8080).
- **Why:** direct and reliable; going through host ports would depend on Docker's
  inter-network rules and the `DOCKER-USER` firewall.

### D14. AzuraCast installer choices

- Stable channel; web-based image updates **off** (root-equivalent container); bot blocking
  **on**; AzuraCast's own Let's Encrypt **off** (Caddy does HTTPS); web proxy for radio **on**;
  on-demand streaming **off**; station short name `radio_tora` without accents.

### D15. Domain: `radiotora.com.br` at Registro.br

- **Considered:** `radio-tora.com.br` (hyphens are hard to say on air), registering through
  Hostinger (cheaper first year, billed in EUR).
- **Why:** paid in BRL, stable renewal price, official registry. Service provider: **NENHUM**.

### D16. `www` is canonical

- **Decision:** Vercel's recommendation: apex `radiotora.com.br` 308-redirects to `www`.
- **Why:** Vercel default; the API already allows both origins.

### D17. Private GitHub repo; VPS uses a read-only deploy key

- The operator's work machine keeps work git credentials untouched; the cloud agent pushes using
  the owner's GitHub app authorization.

### D18. Fully automatic deploys

- **Decision:** site via Vercel; API + Caddy + compose config via a CI `deploy` job after all
  checks pass, using an SSH key restricted to `deploy.sh`.
- **Considered:** pull-based polling on the VPS, building images in CI and pulling from GHCR,
  manual deploys.
- **Why:** "push and forget" with a tiny blast radius if the CI key leaks.

### D19. Non-secret configuration lives in git

- **Decision:** domain, CORS, station, intervals, AutoDJ name in `infra/docker-compose.yml`;
  only secrets in `infra/.env.api` / `.env.caddy` on the server.
- **Why:** configuration changes deploy automatically and are reviewable.

### D20. Public npm registry per project

- **Decision:** `bunfig.toml` + `.npmrc` pin `registry.npmjs.org`.
- **Why:** the operator's machine uses a corporate registry; the lockfile must stay portable.

### D21. Documentation language

- **Decision:** all documentation, configuration comments, scripts and code comments in English.
  Website text and API error messages stay in Brazilian Portuguese (they are for listeners).

### D22. Letter cooldown instead of a ranking

- **Decision:** one letter per nick and per connection (IP HMAC) every 5 minutes, with a
  countdown on the site; the "Ajudantes" ranking (`GET /ranking`) was removed.
- **Considered:** keeping the ranking with stricter limits.
- **Why:** a ranking rewards sending many letters, which invites flooding; the cooldown keeps
  requests readable for the DJ. The per-connection rule stops nick switching; 5 minutes keeps
  CGNAT collisions harmless.

### D23. Upcoming events as a file in the website

- **Decision:** events live in `apps/web/src/content/events.ts`; publishing one is a commit to
  `main`. Past events hide themselves.
- **Considered:** an events table with an admin route.
- **Why:** few events per month, no admin UI on the site; a file is the simplest safe option.

### D24. Backoffice with Discord login (replaces "no login on the website")

- **Decision:** a team area at `/backoffice`, with login through Discord (OAuth2, scope
  `identify`). Two roles: **admin** (the whole site) and **locutor** (letters only). New people
  get in only through a single-use invite link created by an admin; afterwards they just log in
  with Discord. Server-side sessions in SQLite.
- **Considered:** own usernames and passwords (we would have to store and protect passwords,
  resets and 2FA); access requests approved by an admin (strangers could fill the queue);
  typing each person's Discord id (needs Developer Mode); terminal-only moderation.
- **Why:** the team already has Discord accounts; no passwords live on our side; invites cost
  the team no effort and strangers leave no trace. The terminal `ADMIN_TOKEN` stays for
  emergencies.
- **Phases:** 1) login, letters and access management (done); 2) events and team managed in the
  backoffice (they move from `apps/web/src/content/` and the seed to the database); 3) audit log.

### D25. Habbo nick linked to each Discord account

- **Decision:** on first access every team member links their Habbo nick. The API checks that
  the nick exists in Habbo's public API and keeps the official spelling; one nick per member.
  If Habbo is unreachable, the nick is accepted as typed (a Habbo outage must not lock the team
  out).
- **Considered:** proving ownership with a code in the Habbo motto.
- **Why:** only a few invited people use the backoffice, so trust is enough; the link prepares
  backoffice phase 2 (team page and live presenter tied to real accounts).

### D26. Team and events managed in the backoffice (replaces D23)

- **Decision:** upcoming events live in the database (`events` table; the 11/12 event was moved
  there by a migration) and are edited by admins in the backoffice, like the website team.
  The site reads `GET /events` and `GET /team` (cached 60 s).
- **Why:** with the backoffice in place, a commit per event or a terminal command per team
  change was more work than it is worth. The terminal `PUT /admin/team` stays for emergencies.

### D27. "Programação de hoje" follows who is really live

- **Decision:** the website combines AzuraCast's schedule (times) with now-playing (real time,
  SSE). A DJ slot is "no ar" only when the DJ is actually live; before that it says "começa já
  já"; someone live outside the schedule is shown on top as "Ao vivo agora". The rule is a pure
  function (`liveSchedule`, `packages/shared`) with tests.
- **Why:** the schedule alone said "no ar" at the slot's time even if the DJ had not started,
  and showed nothing for unscheduled lives. Reusing the existing SSE adds no server load.

### D28. Resource budget on the VPS

- **Decision:** keep the API lean on the single VPS: one SSE stream per page; now-playing and
  schedule fetched on a timer regardless of listeners; only errors, changes and slow requests
  logged; Docker healthcheck with busybox `wget` (no extra Bun process); bounded Discord queue
  (100); daily purge of letters, sessions and old invites; deploys prune old images and build
  cache; the SSE stream is never compressed. CI validates the Caddyfile and waits for the
  image's own healthcheck before any deploy.
- **Why:** the VPS has a fixed price and a 4 TB transfer allowance (throttled, not billed, when
  exceeded); the real risk is running out of memory, disk or transfer, not an extra bill.

### D29. Top supporters, job applications, autoplay

- **Top supporters:** amounts in Habbo coins, entered by admins. The site shows only position
  and nick (amounts are personal; nobody is ranked by money in public).
- **Job applications:** public form (nick + text) with the same anti-abuse family as letters
  (cooldown per nick and connection, honeypot, no links, size limits, retention); only admins
  read them.
- **Autoplay:** the radio tries to start on its own once. Browsers often block sound before any
  interaction; then nothing else happens and the OUVIR button works as usual (a "click
  anywhere" fallback and a hint were tried and dropped: they felt intrusive). Volume keeps the
  original five bars, starting on the middle one; hovering a bar shows its percentage.

### D30. No "Programação de hoje" block on the website (replaces D27)

- **Decision:** the website no longer shows today's schedule. AzuraCast's schedule is still read
  by the API to name the show in "No ar agora"; `GET /schedule/today` stays available.
- **Why:** with "No ar agora" on the same page, the block repeated information and was
  ambiguous for listeners.
