/**
 * Upcoming events shown on the home page ("Próximos eventos").
 *
 * To add, change or remove an event, edit this list and push to `main`: Vercel deploys it.
 * Events disappear automatically the day after their date (America/Sao_Paulo).
 *
 * - date:  YYYY-MM-DD
 * - time:  "HH:MM" (Brasília), optional; without it the site says "horário a confirmar"
 * - title: short, shows in bold
 * - details: one short sentence, optional
 */
export type RadioEvent = {
  date: string;
  time?: string;
  title: string;
  details?: string;
};

export const events: RadioEvent[] = [
  {
    date: '2026-12-11',
    time: '20:00',
    title: 'Premiação dos rankings',
    details: 'Entrega dos prêmios dos rankings da Carpintaria.',
  },
];
