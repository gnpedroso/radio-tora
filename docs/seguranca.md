# Segurança da Rádio Tora

O que pode dar errado numa rádio pequena e como cada risco foi tratado.
Mudou algo aqui? Atualize este arquivo, o `CLAUDE.md` e os testes.

## Ameaças e defesas

| Risco                                      | Defesa                                                                                                                                                                                                           | Onde                                                                   |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Spam/flood de cartinhas                    | 3 por IP a cada 10 min, 20 por IP por dia, 5 por nick por hora, duplicata bloqueada por 6h, honeypot, links proibidos                                                                                            | `lib/rate-limit.ts`, `modules/letters/service.ts`, `shared/schemas.ts` |
| Excesso de requisições                     | 600 req/min por IP (alto por causa do CGNAT), limite de conexões SSE (20/IP, 500 no total)                                                                                                                       | `app.ts`, `now-playing/routes.ts`                                      |
| XSS (código no nick/recado)                | Nick só com caracteres permitidos; texto limpo de caracteres de controle e invisíveis; React escapa tudo; `dangerouslySetInnerHTML` proibido pelo lint; CSP `script-src 'self'`                                  | `shared`, `biome.json`, `vercel.json`                                  |
| SQL injection                              | Todas as queries com parâmetros nomeados                                                                                                                                                                         | `modules/*/repository.ts`                                              |
| SSRF                                       | A API só chama a URL do AzuraCast definida no `.env`; nunca uma URL vinda do usuário; sem seguir redirecionamentos; resposta limitada a 512 KB                                                                   | `now-playing/azuracast.ts`                                             |
| Dados maliciosos do AzuraCast              | Resposta validada com Zod; URLs que não sejam http(s) descartadas                                                                                                                                                | `now-playing/azuracast.ts`                                             |
| Vazamento de segredos                      | `.env` fora do git; API não sobe com segredo fraco ou de exemplo; nada sensível em `VITE_*`; sem sourcemaps em produção                                                                                          | `env.ts`, `.gitignore`, `vite.config.ts`                               |
| Acesso indevido ao admin                   | Token de 64 caracteres, comparação em tempo constante, rate limit, log de falhas, opção de liberar só por IP no Caddy                                                                                            | `lib/auth.ts`, `Caddyfile`                                             |
| Vazamento de erro interno                  | Handler global devolve mensagem genérica, sem stack trace                                                                                                                                                        | `lib/errors.ts`                                                        |
| Clickjacking / sniffing                    | `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`                                                                                                                                                     | `vercel.json`, `app.ts`                                                |
| CORS aberto                                | Lista fechada em `CORS_ORIGINS`; em produção só `https://` e nunca `*`                                                                                                                                           | `env.ts`, `app.ts`                                                     |
| Corpo gigante / DoS simples                | 4 KB nas cartinhas, 64 KB no admin e no Caddy                                                                                                                                                                    | `letters/routes.ts`, `Caddyfile`                                       |
| Invasão da VPS                             | SSH só com chave, sem root, fail2ban, firewall, atualizações automáticas                                                                                                                                         | `infra/scripts/setup-server.sh`                                        |
| Portas internas expostas                   | API sem porta publicada; `DOCKER-USER` bloqueia 8080/8443/8000–8499 de fora (Docker ignora o ufw)                                                                                                                | `docker-compose.yml`, `setup-server.sh`                                |
| Container comprometido                     | Usuário sem root, sistema de arquivos só leitura, sem capabilities, `no-new-privileges`, limites de memória/processos                                                                                            | `docker-compose.yml`, `Dockerfile`                                     |
| Deploy automático usado para invadir a VPS | A chave do GitHub Actions tem `restrict` + comando forçado: só executa `deploy.sh` (sem terminal, túnel ou outros comandos); a VPS é verificada pelo `known_hosts`; deploy só da `main` e só depois do CI passar | `.github/workflows/ci.yml`, `docs/deploy.md`                           |
| Perda de dados                             | Backup diário do SQLite (14 dias) + backup próprio do AzuraCast                                                                                                                                                  | `infra/scripts/backup.sh`                                              |
| Dependência vulnerável                     | Versões fixas, `bun.lock` congelado, Dependabot, `bun audit` no CI                                                                                                                                               | `.github/`                                                             |

## LGPD

- **IP não é guardado.** Só um HMAC (com segredo) para aplicar limites. Logs não têm IP nem conteúdo.
- **Retenção:** cartinhas são apagadas depois de `LETTER_RETENTION_DAYS` (padrão 90 dias).
- **Dados coletados:** nick público do Habbo, nome da música e recado. Nada de e-mail ou senha.
- **Discord:** se ligado, nick, música e recado também vão para o canal privado da equipe.
  Mantenha o canal fechado e apague mensagens antigas de vez em quando.
- **Avatares** vêm direto do servidor público do Habbo (`referrerPolicy="no-referrer"`).
- Fontes servidas pelo próprio site (sem Google Fonts), então o visitante não é rastreado por terceiros.

## Checklist antes de cada lançamento

- [ ] `bun run check` passando
- [ ] `.env` de produção com segredos novos (`openssl rand -hex 32`), `chmod 600`
- [ ] `CORS_ORIGINS` só com os domínios reais
- [ ] CSP do `vercel.json` com os domínios reais
- [ ] `ssh root@IP` recusado; `ssh tora@IP` com senha recusado
- [ ] `http://IP:8080` e `http://IP:8000` não respondem de fora
- [ ] Backup rodou (`ls ~/backups/radio-tora`) e foi testado restaurar uma vez
- [ ] AzuraCast com senha forte e 2FA ligado na conta de admin
- [ ] Canal do Discord das cartinhas é privado (só a equipe vê)

## Se o ADMIN_TOKEN vazar

1. Gere um novo (`openssl rand -hex 32`) e troque em `infra/.env.api`.
2. `docker compose up -d` (reinicia a API com o novo token).
3. Revise `GET /admin/letters` e a programação para ver se algo foi alterado.

## Limites conhecidos

- Nick das cartinhas **não é verificado**: alguém pode mandar cartinha com nick de outra pessoa.
  O ranking "Ajudantes" é só diversão. Se um dia precisar ser confiável, dá para verificar o nick
  pela missão do perfil do Habbo.
- Rate limit é em memória: zera se a API reiniciar. Aceitável com uma instância.
