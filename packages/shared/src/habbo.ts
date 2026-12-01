/**
 * Regras de nick do Habbo usadas no front e no back.
 * O Habbo aceita letras, números e alguns símbolos; mantemos uma lista fechada
 * para nunca aceitar caracteres que possam quebrar URLs ou HTML.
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

/** URL do avatar oficial (imagem pública do Habbo). O nick é sempre codificado. */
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
