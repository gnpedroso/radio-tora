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
