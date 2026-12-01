# Roadmap

## Pronto ✅

- Site A4 (Natal) com player ao vivo, pop-up para o hotel, cartinhas, ranking e equipe
- Programação lida do AzuraCast (sem editar em dois lugares)
- Cartinhas no Discord via webhook (opcional), com proteção contra menções e spam
- API com cache do AzuraCast, SSE, anti-abuso e admin por token (terminal)
- Infra na VPS no Brasil (AzuraCast + Caddy + API) e site na Vercel, com documentação

## Decisões atuais

- **Sem login no site.** A equipe usa o Discord (cartinhas) e o AzuraCast (transmissão e agenda),
  que já têm login próprio.
- **Sem presente diário** por enquanto.

## Próximas ideias

- **Tema pós-Natal**: `VITE_CHRISTMAS=false` já desliga neve e luzinhas; desenhar a versão de verão
- **Histórico** "tocou agora há pouco" (vem pronto na API do AzuraCast)
- **Monitoramento** simples (Uptime Kuma ou similar) avisando no Discord se a rádio cair
- **Painel da equipe com login**, se um dia o Discord não der conta (o desenho já está pensado:
  sessão em cookie `HttpOnly`, senhas com argon2id, papéis e auditoria)
