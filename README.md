# Rádio Tora

Fan web radio for the carpentry room ("carpintaria") of Habbo Hotel Brazil.

- **Website:** https://www.radiotora.com.br (React + Vite on Vercel)
- **API:** https://api.radiotora.com.br (Bun + Hono + SQLite on a VPS in São Paulo)
- **Radio:** https://radio.radiotora.com.br (AzuraCast: Icecast + AutoDJ + live DJs)

Architecture, conventions and security rules: **[CLAUDE.md](CLAUDE.md)**.

## Documentation

| Document                                               | What's inside                                                                                                              |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| [docs/inventory.md](docs/inventory.md)                 | Every real value: domains, DNS records, server, ports, paths, accounts, where secrets live                                 |
| [docs/deployment.md](docs/deployment.md)               | Step-by-step production setup from zero (VPS, hardening, AzuraCast, domain/DNS, GitHub, API + Caddy, Vercel, auto-deploys) |
| [docs/operations.md](docs/operations.md)               | Day-to-day runbook: deploys, AzuraCast, DJs, secrets, moderation, backups, troubleshooting                                 |
| [docs/local-development.md](docs/local-development.md) | Running everything on your machine, registry setup, local AzuraCast                                                        |
| [docs/security.md](docs/security.md)                   | Threat model, defenses, privacy (LGPD), pre-release checklist                                                              |
| [docs/api.md](docs/api.md)                             | API routes and configuration variables                                                                                     |
| [docs/decisions.md](docs/decisions.md)                 | Why each choice was made                                                                                                   |
| [docs/roadmap.md](docs/roadmap.md)                     | What's done and what's next                                                                                                |

## Quick start (local)

Requires [Bun](https://bun.sh) 1.4+.

```bash
bun install
cp apps/api/.env.example apps/api/.env      # then generate secrets: see docs/local-development.md
cp apps/web/.env.example apps/web/.env
bun --cwd apps/api run seed
bun run dev                                 # website http://localhost:5173, API :3000
```

## Commands

| Command          | What                                                       |
| ---------------- | ---------------------------------------------------------- |
| `bun run dev`    | API + website in development mode                          |
| `bun run check`  | lint + typecheck + tests + build (run before every commit) |
| `bun run test`   | API tests                                                  |
| `bun run format` | format code and organize imports                           |

## Repository layout

```
apps/web         website (React + Vite)          → Vercel
apps/api         API (Bun + Hono + SQLite)       → VPS (Docker)
packages/shared  Zod contracts shared by both
infra            docker-compose, Caddyfile, server scripts, local AzuraCast
docs             documentation
```

## Deploying

Push to `main`. CI runs lint, typecheck, tests and builds; if everything passes, Vercel publishes
the website and the `deploy` job updates the API on the VPS. Details:
[docs/deployment.md §10](docs/deployment.md#10-automatic-deploys-github-actions).

Fan site, not affiliated with Sulake/Habbo.
