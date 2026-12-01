/**
 * Habbo nick rules shared by the website and the API.
 * Habbo accepts letters, digits and a few symbols; we keep a closed list so we
 * never accept characters that could break URLs or HTML.
 */
export const HABBO_NICK_REGEX = /^[A-Za-z0-9\-=?!@:.,_]{1,32}$/;

export const HABBO_HOTELS = [
  'com.br',
  'com',
  'es',
  'fi',
  'it',
  'nl',
  'de',
  'fr',
  'com.tr',
] as const;
export type HabboHotel = (typeof HABBO_HOTELS)[number];

/** Official avatar URL (Habbo's public imaging). The nick is always encoded. */
export function habboAvatarUrl(
  nick: string,
  opts: { hotel?: HabboHotel; size?: 's' | 'm' | 'l'; headOnly?: boolean } = {},
): string {
  const hotel = opts.hotel ?? 'com.br';
  const params = new URLSearchParams({
    user: nick,
    direction: '2',
    head_direction: '3',
    size: opts.size ?? 'l',
  });
  if (opts.headOnly) params.set('headonly', '1');
  return `https://www.habbo.${hotel}/habbo-imaging/avatarimage?${params.toString()}`;
}
