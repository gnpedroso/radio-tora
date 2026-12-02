# Roadmap

## Done

- Website (A4 Christmas theme): live player, pop-up player for use next to the Habbo client,
  letters ("cartinhas") with a cooldown, upcoming events, today's schedule, team.
- API: AzuraCast now-playing cache + SSE, schedule from AzuraCast, letters with anti-abuse rules,
  optional Discord forwarding, admin via token.
- Production: VPS in São Paulo (AzuraCast + Caddy + API), Vercel, domain `radiotora.com.br`,
  fully automatic deploys, complete documentation.

## Current decisions

- Backoffice with Discord login (D24). Phase 1 done: letters and access management.
- No daily gift for now.

## Next ideas

- **Post-Christmas theme:** `VITE_CHRISTMAS=false` already removes snow/lights; design a summer
  version.
- **"Recently played"** section (AzuraCast already returns the history).
- **Monitoring:** uptime checks (e.g. Uptime Kuma) alerting Discord when the radio or API is down.
- **Turn off AzuraCast public pages** once the website is the only public player (see operations).
- **Backoffice phase 2:** events and team managed in the backoffice (database instead of
  `apps/web/src/content/events.ts` and the seed).
- **Backoffice phase 3:** audit log (who changed what and when), visible to admins.
- **Nick verification** through a code in the Habbo profile motto (would make nick-based features trustworthy
  and would enable rewards).
- **Off-site backups** (copy `~/backups` to object storage automatically).
