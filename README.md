# 🪓 Rádio Tora

A rádio da carpintaria do Habbo Hotel. Site em React (Vercel), API em Bun + Hono e áudio pelo
AzuraCast numa VPS no Brasil.

> Arquitetura, convenções e regras de segurança: **[CLAUDE.md](CLAUDE.md)**.

## Rodando na sua máquina

Pré-requisito: [Bun](https://bun.sh) 1.4+.

```bash
bun install
cp apps/api/.env.example apps/api/.env      # gere os segredos com: openssl rand -hex 32
cp apps/web/.env.example apps/web/.env
bun --cwd apps/api run seed                 # equipe de exemplo
bun run dev                                 # site em http://localhost:5173, API em :3000
```

Sem AzuraCast configurado, o site abre normalmente: rádio "fora do ar" e programação vazia
(a programação é montada no AzuraCast). Sem webhook do Discord, as cartinhas ficam só no banco.

## Comandos

| Comando          | O que faz                                                 |
| ---------------- | --------------------------------------------------------- |
| `bun run dev`    | API + site em modo desenvolvimento                        |
| `bun run check`  | lint + tipos + testes + build (rode antes de cada commit) |
| `bun run test`   | testes da API                                             |
| `bun run format` | formata o código                                          |

## Documentação

- [docs/azuracast-local.md](docs/azuracast-local.md): AzuraCast na sua máquina para testar
- [docs/deploy.md](docs/deploy.md): colocar no ar (VPS no Brasil, AzuraCast, API, Vercel, domínio)
- [docs/seguranca.md](docs/seguranca.md): como a rádio se protege e checklist
- [docs/api.md](docs/api.md): rotas da API
- [docs/roadmap.md](docs/roadmap.md): próximas etapas

## Estrutura

```
apps/web         site (React + Vite)          → Vercel
apps/api         API (Bun + Hono + SQLite)    → VPS (Docker)
packages/shared  contratos (Zod) usados pelos dois
infra            docker-compose, Caddy e scripts da VPS
docs             documentação
```

Fã-site sem ligação oficial com a Sulake/Habbo.
