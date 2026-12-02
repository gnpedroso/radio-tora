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

type AvatarOpts = { hotel?: HabboHotel; size?: 's' | 'm' | 'l'; headOnly?: boolean };

/** Outfit ("figure") recipe as Habbo writes it: parts like `hr-3247-1401` joined by dots. */
export const HABBO_FIGURE_REGEX =
  /^[a-z]{2}-\d{1,6}(-\d{1,6}){0,3}(\.[a-z]{2}-\d{1,6}(-\d{1,6}){0,3}){0,19}$/;

function imagingUrl(who: Record<string, string>, opts: AvatarOpts): string {
  const hotel = opts.hotel ?? 'com.br';
  const params = new URLSearchParams({
    ...who,
    direction: '2',
    head_direction: '3',
    size: opts.size ?? 'l',
  });
  if (opts.headOnly) params.set('headonly', '1');
  return `https://www.habbo.${hotel}/habbo-imaging/avatarimage?${params.toString()}`;
}

/** Official avatar URL of a player (Habbo's public imaging). The nick is always encoded. */
export function habboAvatarUrl(nick: string, opts: AvatarOpts = {}): string {
  return imagingUrl({ user: nick }, opts);
}

/** Avatar drawn from an outfit recipe, with no account behind it (e.g. the AutoDJ). */
export function habboFigureUrl(figure: string, opts: AvatarOpts = {}): string {
  return imagingUrl({ figure }, opts);
}
