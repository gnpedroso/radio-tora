# CLAUDE.md — Rádio Tora

Guia para quem (pessoa ou IA) for trabalhar neste repositório. Leia antes de mudar qualquer coisa.

## O que é

A **Rádio Tora** é uma web rádio de fãs do Habbo Hotel (BR), ligada ao quarto da carpintaria.
Público pequeno (até ~50 ouvintes simultâneos). Prioridades, nesta ordem:
**segurança → simplicidade → custo baixo → visual fiel ao design**.

Visual: tema "A4 · Natal na Carpintaria" — madeira em pixel, janelas pretas com borda branca
no estilo do Habbo, neve, luzinhas e fita vermelha. O tema de Natal liga/desliga por variável
de ambiente (`VITE_CHRISTMAS`).

## Arquitetura

```
Vercel (grátis)                      VPS no Brasil (São Paulo, Ubuntu 24.04, 4 GB)
┌───────────────────┐  HTTPS / SSE   ┌──────────────────────────────────────────────┐
│ apps/web          │ ─────────────► │ Caddy :80/:443 (HTTPS automático)            │
│ React + Vite + TS │                │  ├─ api.<domínio>   → apps/api (Bun + Hono)  │
│ site + /player    │                │  │                     └─ SQLite (volume)     │
└───────────────────┘                │  └─ radio.<domínio> → AzuraCast (rede Docker) │
         │      áudio (stream)       │        Icecast + AutoDJ (Liquidsoap) + painel │
         └─────────────────────────► │  DJ ao vivo: porta 8005 (BUTT/Mixxx)          │
                                     └──────────────────────────────────────────────┘
```

- **Áudio**: AzuraCast (open source) instalado com o instalador oficial em `/var/azuracast`,
  com portas 8080/8443 fechadas para fora (usadas só por túnel SSH). Caddy e API entram na rede
  Docker do AzuraCast (`azuracast_default`) e falam com o container `azuracast:80` direto.
  Ouvintes tocam o stream por `https://radio.<domínio>/listen/...`.
- **API** (`apps/api`): Bun + Hono. Faz cache do "tocando agora" (1 consulta a cada 10s) e da
  agenda (a cada 5 min) do AzuraCast, independente do número de ouvintes, e repassa o "tocando
  agora" em tempo real via SSE. Guarda cartinhas e equipe no SQLite e, se configurado, manda cada
  cartinha para um canal privado do Discord (webhook).
- **Fonte da verdade da programação = AzuraCast.** Playlists agendadas (AutoDJ) e horários dos
  locutores são montados no painel do AzuraCast; o site só lê. Não existe tabela de programação.
- **Sem login no site** (decisão do "caminho enxuto"): a equipe lê as cartinhas no Discord e
  transmite/agenda pelo AzuraCast, que já tem login próprio.
- **Front** (`apps/web`): React 19 + Vite + TanStack Query, hospedado na Vercel.
  Duas telas: `/` (site) e `/player` (janela pop-up para usar ao lado do Habbo).
- **Contratos** (`packages/shared`): schemas Zod e tipos usados pelo front E pelo back.
  Qualquer mudança no formato da API começa aqui.

### Estrutura de pastas

```
apps/
  api/
    src/
      index.ts            # sobe o servidor, jobs (limpeza), desligamento limpo
      app.ts              # monta o Hono: middlewares de segurança + rotas (testável)
      env.ts              # validação das variáveis de ambiente (falha cedo se algo errado)
      db/                 # client.ts (SQLite + migrações), migrations.ts, seed.ts, seed-data.ts
      lib/                # azuracast (fetch seguro), auth, rate-limit, client-ip, crypto, errors, logger, time
      modules/<recurso>/  # repository.ts (SQL) → service.ts (regras) → routes.ts (HTTP)
        now-playing/      # cache + SSE do "tocando agora"
        schedule/         # agenda lida do AzuraCast (cache 5 min)
        letters/          # cartinhas + discord.ts (webhook)
        team/  ranking/  admin/  health/
    tests/                # bun test (usa app.request, banco :memory:)
    Dockerfile
  web/
    src/
      api/                # client.ts (fetch + validação Zod), hooks.ts (TanStack Query + SSE)
      player/             # AudioProvider: um único <audio> para o site todo
      components/         # Window (janela Habbo), NowPlayingCard, LetterForm, Blocks, ...
      routes/             # Home (/) e PopupPlayer (/player)
      lib/                # config, storage seguro, tempo
      styles/theme.css    # tokens de cor + todos os estilos (tema A4)
    vercel.json           # cabeçalhos de segurança (CSP etc.) e rewrite do /player
packages/shared/src/      # schemas.ts (contratos), habbo.ts (regras de nick, URL de avatar)
infra/                    # docker-compose (api + caddy), Caddyfile, scripts da VPS
  local/                  # AzuraCast local para testes (portas só em 127.0.0.1)
docs/                     # deploy, segurança, API, roadmap
```

### Fluxos principais

- **Tocando agora**: `NowPlayingService` consulta `GET {AZURACAST_URL}/api/nowplaying/{estação}`
  → normaliza para `NowPlaying` (schema em `shared`) → guarda em memória → notifica inscritos.
  O front abre `EventSource(/now-playing/stream)`; se cair, consulta `/now-playing` a cada 15s.
- **Cartinha**: formulário → `POST /letters` → validação Zod (shared) → regras anti-abuso
  (`LettersService`) → SQLite → fila do `DiscordNotifier` (se `DISCORD_WEBHOOK_URL` existir).
  Falha no Discord nunca afeta quem enviou. Ranking "Ajudantes" = contagem por nick nos últimos
  30 dias, ignorando rejeitadas. Moderação por `/admin/letters` (token, pelo terminal).
- **Programação**: `ScheduleService` lê `GET {AZURACAST_URL}/api/station/{estação}/schedule`,
  guarda 5 min em memória e devolve os itens de hoje no fuso `America/Sao_Paulo`. O item no ar
  dá o nome do programa no "tocando agora". Itens `streamer` = locutor ao vivo; `playlist` = AutoDJ.

## Comandos

```bash
bun install                 # na raiz (workspaces)
bun run dev                 # api (:3000) + web (:5173) juntos
bun run dev:api | dev:web   # separado
bun --cwd apps/api run seed # preenche a equipe inicial (só se vazia)
bun run check               # lint + typecheck + testes + build (rode antes de todo commit)
bun run format              # Biome formata e organiza imports
```

Em dev, copie `apps/api/.env.example` → `apps/api/.env` e `apps/web/.env.example` → `apps/web/.env`.
Sem `AZURACAST_URL`, a API roda normalmente: rádio "fora do ar" e programação vazia.
Sem `DISCORD_WEBHOOK_URL`, as cartinhas ficam só no banco.

## Convenções

- **Registry**: o projeto sempre instala do npm público (`bunfig.toml` e `.npmrc` na raiz), mesmo
  em máquinas com registry corporativo. O `bun.lock` não pode conter URLs de registries privados.
  Nunca coloque tokens nesses arquivos.
- **TypeScript estrito** em tudo. Sem `any` (Biome bloqueia).
- **Contrato primeiro**: novo campo/rota → schema em `packages/shared` → back → front.
- **Back em camadas**: `routes` só traduz HTTP; regra de negócio no `service`; SQL só no
  `repository`. Rotas recebem dependências por parâmetro (nada de import global de estado).
- **SQL sempre com parâmetros** (`$nome`). Nunca concatenar texto do usuário em SQL.
- **Migrações**: só acrescentar no fim de `db/migrations.ts`. Nunca editar uma já aplicada.
- **Erros**: lance `HttpError(status, mensagem em português amigável)`. O handler global nunca
  devolve stack trace.
- **Front**: dados do servidor só via hooks em `api/hooks.ts`. Toda resposta é validada com Zod.
  Nada de `dangerouslySetInnerHTML`. Estilos em `styles/theme.css`, reaproveitando os tokens.
- **Textos da interface** em português do Brasil, no tom da rádio (leve, "lenhador").
- **Testes**: toda regra de segurança/abuso tem teste em `apps/api/tests`.

## Segurança (regras que não se quebram)

Detalhes e justificativas em `docs/seguranca.md`. Resumo:

1. **Segredos** só em `.env` (fora do git). A API recusa subir com segredo fraco ou de exemplo.
2. **Nada sensível no front**: a URL interna do AzuraCast, o `ADMIN_TOKEN` e o
   `DISCORD_WEBHOOK_URL` nunca vão para `VITE_*` (tudo que é `VITE_*` fica público no navegador).
3. **Validação dupla**: front valida para ajudar o usuário; back valida porque o front não é
   confiável. Limites de tamanho em todo campo; corpo máximo de 4 KB nas cartinhas.
4. **Anti-abuso**: limite por IP (global, cartinhas, admin), por nick, bloqueio de duplicata,
   honeypot, links proibidos no recado. Limites folgados por causa do CGNAT (muitas casas no
   Brasil dividem o mesmo IP).
5. **LGPD**: não guardamos IP, só um HMAC dele (`IP_HASH_SECRET`). Cartinhas são apagadas após
   `LETTER_RETENTION_DAYS`. Logs não têm IP nem conteúdo das cartinhas.
6. **Cabeçalhos**: CSP restrita no site (`vercel.json`) e na API (`default-src 'none'`), HSTS,
   nosniff, sem iframe. CORS só para domínios listados em `CORS_ORIGINS` (nunca `*`).
7. **Infra**: a API não publica porta (só o Caddy fala com ela); container sem root, somente
   leitura, sem capabilities. Portas internas do AzuraCast bloqueadas para fora
   (`DOCKER-USER`). SSH só com chave, fail2ban, atualizações automáticas.
8. **Admin**: token Bearer comparado em tempo constante, com rate limit e log de falhas.
   Pode ser restrito por IP no `Caddyfile`. Não existe tela de admin no site.
9. **Discord**: só a API chama o webhook; `allowed_mentions` vazio e markdown/menções escapados
   (ninguém consegue `@everyone` por cartinha); fila com tempo limite; links proibidos em
   música e recado.

Ao mexer em qualquer coisa acima, atualize `docs/seguranca.md` e os testes.

## Estado atual e próximos passos

**Deploy**: tudo é automático a partir da `main`. Site → Vercel. API + Caddy → job `deploy`
do CI (SSH com chave restrita a `infra/scripts/deploy.sh`), só depois de lint/tipos/testes/build
passarem. Configuração que não é segredo fica em `infra/docker-compose.yml` (no git); na VPS
ficam só os segredos (`infra/.env.api`, `infra/.env.caddy`).

**Pronto**: site A4, player ao vivo + pop-up, cartinhas (banco + Discord), ranking, programação
lida do AzuraCast, equipe, infra e documentação.

**Decidido por enquanto**: sem login no site, sem presente diário. Próximas ideias em
`docs/roadmap.md` (versão "pós-Natal" do tema, histórico de músicas, monitoramento).
