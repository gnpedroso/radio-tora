# API da Rádio Tora

Base: `https://api.radiotora.com.br`. Respostas em JSON. Erros sempre como `{ "error": "mensagem" }`.
Formatos exatos: `packages/shared/src/schemas.ts`.

## Público

| Método | Rota                  | Descrição                                                                                                                 |
| ------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health`             | `{ ok, db, radioOnline }`                                                                                                 |
| GET    | `/now-playing`        | Tocando agora (`NowPlaying`). Cache 5s.                                                                                   |
| GET    | `/now-playing/stream` | SSE. Evento `now-playing` a cada mudança, `ping` a cada 25s.                                                              |
| GET    | `/schedule/today`     | Programação de hoje, lida do AzuraCast: `{ timeZone, slots[] }`. Slot: `{ id, start, end, show, presenter, live, isNow }` |
| GET    | `/team`               | `{ members[] }`                                                                                                           |
| GET    | `/ranking`            | Ajudantes dos últimos 30 dias `{ period, entries[] }`                                                                     |
| POST   | `/letters`            | Envia cartinha. Corpo: `{ nick, song, message?, website? }` → `201 { ok, id }`                                            |

Se `DISCORD_WEBHOOK_URL` estiver configurado, cada cartinha aceita também é postada no canal do Discord.

Códigos de `/letters`: `400` dados inválidos · `409` música repetida · `413` grande demais ·
`429` limite atingido (veja `Retry-After`).

## Admin (cabeçalho `Authorization: Bearer <ADMIN_TOKEN>`)

| Método | Rota                                             | Descrição                                               |
| ------ | ------------------------------------------------ | ------------------------------------------------------- |
| GET    | `/admin/letters?status=new&limit=50&before=<id>` | Lista cartinhas (mais novas primeiro)                   |
| PATCH  | `/admin/letters/:id`                             | `{ status: "read" \| "played" \| "rejected" \| "new" }` |
| PUT    | `/admin/team`                                    | Substitui a equipe: `{ members: [{ nick, role }] }`     |

Exemplo:

```bash
curl -H "Authorization: Bearer $ADMIN_TOKEN" "https://api.radiotora.com.br/admin/letters?status=new"
```

A programação não tem rota de escrita: ela é editada no painel do AzuraCast
(playlists agendadas e horários dos locutores).
