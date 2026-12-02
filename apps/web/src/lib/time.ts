/** Today's date as YYYY-MM-DD in the given timezone. */
export function todayIso(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** "11/12" and "sexta" for a YYYY-MM-DD date. */
export function formatEventDate(iso: string): { day: string; weekday: string } {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' })
    .format(date)
    .replace('-feira', '');
  return { day: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`, weekday };
}

/** "4:05" for a number of seconds. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Days left until the given date (in the given timezone). 0 on the day itself. */
export function daysUntil(month: number, day: number, timeZone: string, now = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [y, m, d] = parts.split('-').map(Number) as [number, number, number];
  const today = Date.UTC(y, m - 1, d);
  let target = Date.UTC(y, month - 1, day);
  if (target < today) target = Date.UTC(y + 1, month - 1, day);
  return Math.round((target - today) / 86_400_000);
}
