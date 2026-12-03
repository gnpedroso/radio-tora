# API reference

Base URL: `https://api.radiotora.com.br`. JSON everywhere. Errors are always
`{ "error": "<message>" }`; messages are in Brazilian Portuguese because the website shows them
to listeners. Exact shapes: `packages/shared/src/schemas.ts` and
`packages/shared/src/backoffice.ts`. A `429` also carries `retryAfter` (seconds) in the body and
the `Retry-After` header.

## Public

| Method | Route                 | Description                                                                                                                                                                                     |
| ------ | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health`             | `{ ok, db, radioOnline }` (503 if the database is unavailable)                                                                                                                                  |
| GET    | `/now-playing`        | Current song, presenter and stream URL (`NowPlaying`). Cached 5 s.                                                                                                                              |
| GET    | `/now-playing/stream` | Server-Sent Events: `now-playing` on every change, `ping` every 25 s. Connections close after 30 min (browsers reconnect).                                                                      |
| GET    | `/schedule/today`     | Today's schedule from AzuraCast: `{ timeZone, slots[] }`, slot = `{ id, start, end, show, presenter, live, isNow }`                                                                             |
| GET    | `/team`               | `{ members: [{ id, nick, role, show }] }` (`show`: program or `null`)                                                                                                                           |
| GET    | `/events`             | Upcoming events (today onwards, Brasília): `{ events: [{ id, date, time, title, details }] }`. Cached 60 s.                                                                                     |
| GET    | `/supporters`         | Top 10 supporters: `{ supporters: [{ rank, nick }] }`. Amounts are never public. Cached 60 s.                                                                                                   |
| POST   | `/applications`       | "Venha trabalhar conosco": `{ nick, message, website? }` → `201 { ok }`. Message 20–1000 chars, no links; one per nick and per connection every 24 h (`429` + `retryAfter`); 5 per IP per hour. |
| POST   | `/letters`            | Send a letter. Body `{ nick, song, message?, website? }` → `201 { ok, id }`                                                                                                                     |

`website` is a honeypot: humans leave it empty; if filled, the API pretends success and stores
nothing.

`POST /letters` status codes: `400` invalid data or not JSON · `409` same song requested
recently · `413` body too large · `429` cooldown (one letter per nick and per connection every
5 minutes) or rate limited; `retryAfter` says how many seconds to wait.

Accepted letters are also posted to Discord when `DISCORD_WEBHOOK_URL` is set.

## Login (`/auth`)

Team login for the backoffice, with Discord (scope `identify`). The session is a cookie
(`__Host-rt_session` in production; `HttpOnly`, `Secure`, `SameSite=Strict`), valid for
`SESSION_DAYS`. The server keeps only a SHA-256 hash of the token. Responses are
`Cache-Control: no-store`. Every route except the two Discord redirects requires an `Origin` from
`CORS_ORIGINS` when it changes something.

| Method | Route                    | Description                                                                                                                                                    |
| ------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/auth/discord/login`    | Sets a short-lived state cookie and redirects to Discord. Without a Discord app: back to `BACKOFFICE_URL?erro=indisponivel`.                                   |
| GET    | `/auth/discord/callback` | Discord returns here. Ends on `BACKOFFICE_URL`, with `?erro=login\|cancelado\|indisponivel\|sem-acesso\|convite-invalido` on failure                           |
| GET    | `/auth/me`               | `{ user: { id, name, avatarUrl, habboNick, role, status, createdAt, lastLoginAt } }` or `401`                                                                  |
| PUT    | `/auth/me/habbo`         | Link your own Habbo nick: `{ "habboNick": "..." }` → `{ user }`. `400` invalid or not found in Habbo, `409` already linked to someone else                     |
| POST   | `/auth/logout`           | Ends this session                                                                                                                                              |
| POST   | `/auth/logout-all`       | Ends every session of the logged-in person                                                                                                                     |
| GET    | `/auth/dev/login?as=`    | **Development only** (`AUTH_DEV_LOGIN=true`): log in as `admin` or `locutor` without Discord; `as=convidado&convite=<token>` redeems an invite as a new person |

Who gets in:

- Discord ids in `BOOTSTRAP_ADMIN_DISCORD_IDS` are always active admins.
- Team members (status `active`) just log in.
- Anyone else needs an **invite**: the link `{BACKOFFICE_URL}/convite#<token>` leads to
  `/auth/discord/login?convite=<token>`. After Discord, the invite is used up (single use, valid
  for 24 h) and the person joins with the invite's role. Without a valid invite they get
  `?erro=sem-acesso` (or `convite-invalido`) and **nothing is stored** about them.

## Backoffice (`/backoffice`)

Session cookie required; `401` without one, `403` when the role does not allow the route.

| Method | Route                                                 | Roles          | Description                                                                                                    |
| ------ | ----------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------- |
| GET    | `/backoffice/letters?status=new&limit=50&before=<id>` | admin, locutor | `{ letters[], counts: { new, read, played, rejected } }`, newest first                                         |
| PATCH  | `/backoffice/letters/:id`                             | admin, locutor | `{ "status": "new" \| "read" \| "played" \| "rejected" }`                                                      |
| GET    | `/backoffice/staff`                                   | admin          | `{ staff[] }`: active first, then those whose access was removed                                               |
| PATCH  | `/backoffice/staff/:id`                               | admin          | `{ role?: "admin" \| "locutor", status?: "active" \| "disabled" }`. Not on yourself.                           |
| GET    | `/backoffice/invites`                                 | admin          | `{ invites[] }`: open invites (not used, cancelled or expired). Tokens are never listed.                       |
| POST   | `/backoffice/invites`                                 | admin          | `{ "role": "admin" \| "locutor" }` → `201 { invite, url }`. The `url` is shown only once. At most 10 open.     |
| DELETE | `/backoffice/invites/:id`                             | admin          | Cancel an open invite                                                                                          |
| GET    | `/backoffice/team`                                    | admin          | `{ members[] }` in website order                                                                               |
| POST   | `/backoffice/team`                                    | admin          | `{ nick, role, show? }` → `201 { member }`. Nick checked in Habbo (official spelling kept); unique; at most 30 |
| PATCH  | `/backoffice/team/:id`                                | admin          | `{ nick, role, show? }` → `{ member }`                                                                         |
| DELETE | `/backoffice/team/:id`                                | admin          | Remove from the website team                                                                                   |
| PUT    | `/backoffice/team/order`                              | admin          | `{ ids: [...] }` with every member id in the new order (`409` if the list changed meanwhile)                   |
| GET    | `/backoffice/events`                                  | admin          | `{ upcoming[], past[] }` (past = last 30 days)                                                                 |
| POST   | `/backoffice/events`                                  | admin          | `{ date: "YYYY-MM-DD", time?: "HH:MM" \| null, title, details? }` → `201 { event }`                            |
| PATCH  | `/backoffice/events/:id`                              | admin          | Same body → `{ event }`                                                                                        |
| DELETE | `/backoffice/events/:id`                              | admin          | Delete an event                                                                                                |
| GET    | `/backoffice/supporters`                              | admin          | `{ supporters: [{ id, nick, coins }] }`, highest first                                                         |
| POST   | `/backoffice/supporters`                              | admin          | `{ nick, coins }` (Habbo coins, integer ≥ 0) → `201 { supporter }`. Nick checked in Habbo; unique              |
| PATCH  | `/backoffice/supporters/:id`                          | admin          | `{ nick, coins }` → `{ supporter }`                                                                            |
| DELETE | `/backoffice/supporters/:id`                          | admin          | Remove a supporter                                                                                             |
| GET    | `/backoffice/applications?status=new`                 | admin          | `{ applications: [{ id, nick, message, status, createdAt }], counts }`                                         |
| PATCH  | `/backoffice/applications/:id`                        | admin          | `{ "status": "new" \| "read" \| "archived" }`                                                                  |
| DELETE | `/backoffice/applications/:id`                        | admin          | Delete an application                                                                                          |

Disabling someone ends their sessions at once; role changes apply on their next request.

**Habbo nick:** on first access the backoffice asks each person for their Habbo nick
(`PUT /auth/me/habbo`). The API checks it in Habbo's public API
(`https://www.habbo.<HABBO_HOTEL>/api/public/users?name=`) and keeps the official spelling; if
Habbo cannot be reached, the nick is accepted as typed. One nick per team member.

## Admin (terminal, emergency)

Header: `Authorization: Bearer <ADMIN_TOKEN>` (from `infra/.env.api`). Responses are
`Cache-Control: no-store`.

| Method | Route                                            | Description                                                                                                  |
| ------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| GET    | `/admin/letters?status=new&limit=50&before=<id>` | List letters, newest first. `status`: `new`, `read`, `played`, `rejected`                                    |
| PATCH  | `/admin/letters/:id`                             | `{ "status": "read" \| "played" \| "rejected" \| "new" }`                                                    |
| PUT    | `/admin/team`                                    | Emergency only (normally: backoffice). Replace the team: `{ "members": [{ "nick": "...", "role": "..." }] }` |

```bash
TOKEN=$(grep ^ADMIN_TOKEN ~/radio-tora/infra/.env.api | cut -d= -f2)
curl -s -H "Authorization: Bearer $TOKEN" "https://api.radiotora.com.br/admin/letters?status=new"
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H "content-type: application/json" \
  -d '{"members":[{"nick":"SomeNick","role":"Locutor"}]}' https://api.radiotora.com.br/admin/team
```

There is no write route for the schedule: it is edited in AzuraCast (scheduled playlists and DJ
slots).

## Configuration

Environment variables (validated at startup in `apps/api/src/env.ts`; the process exits with a
list of problems if anything is wrong):

| Variable                      | Default                            | Production source                  | Notes                                             |
| ----------------------------- | ---------------------------------- | ---------------------------------- | ------------------------------------------------- |
| `NODE_ENV`                    | `development`                      | compose                            | `production` enforces https origins/URLs          |
| `PORT` / `HOST`               | `3000` / `0.0.0.0`                 | image                              |                                                   |
| `DATABASE_PATH`               | `./data/radio-tora.sqlite`         | image (`/data/...`, Docker volume) |                                                   |
| `CORS_ORIGINS`                | `http://localhost:5173`            | compose                            | comma-separated, no `*` in production             |
| `TRUST_PROXY`                 | `false`                            | compose (`true`)                   | read `X-Forwarded-For` only behind Caddy          |
| `ADMIN_TOKEN`                 | — (required)                       | `.env.api`                         | ≥ 32 chars, not the example value                 |
| `IP_HASH_SECRET`              | — (required)                       | `.env.api`                         | ≥ 32 chars, not the example value                 |
| `AZURACAST_URL`               | empty                              | compose (`http://azuracast:8080`)  | http allowed only for internal hosts              |
| `AZURACAST_STATION`           | `radio_tora`                       | compose                            | letters, digits, `-`, `_` only                    |
| `STREAM_URL`                  | AzuraCast's `listen_url`           | compose                            | public stream URL listeners play                  |
| `NOW_PLAYING_INTERVAL_MS`     | `10000`                            | compose                            | 3 000–120 000                                     |
| `TIMEZONE`                    | `America/Sao_Paulo`                | compose                            |                                                   |
| `AUTODJ_NAME` / `AUTODJ_SHOW` | `AutoDJ` / `Tora Non-Stop`         | compose                            | shown when nobody is live                         |
| `DISCORD_WEBHOOK_URL`         | empty (off)                        | `.env.api`                         | must be a `discord.com/api/webhooks/...` URL      |
| `LETTER_RETENTION_DAYS`       | `90`                               | compose                            | 1–365                                             |
| `DISCORD_CLIENT_ID`           | empty (login off)                  | `.env.api`                         | Discord app → OAuth2 → Client ID                  |
| `DISCORD_CLIENT_SECRET`       | empty                              | `.env.api`                         | required with the client id                       |
| `BOOTSTRAP_ADMIN_DISCORD_IDS` | empty                              | `.env.api`                         | Discord user ids, always active admins            |
| `PUBLIC_API_URL`              | `http://localhost:3000`            | compose                            | Discord redirect = `{this}/auth/discord/callback` |
| `BACKOFFICE_URL`              | `http://localhost:5173/backoffice` | compose                            | its origin must be in `CORS_ORIGINS`              |
| `SESSION_DAYS`                | `14`                               | compose                            | 1–30                                              |
| `HABBO_HOTEL`                 | `com.br`                           | default                            | hotel used to check team Habbo nicks              |
| `AUTH_DEV_LOGIN`              | `false`                            | never                              | development only; refused in production           |
