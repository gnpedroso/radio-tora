import type { HabboHotel } from '@radio-tora/shared';
import { z } from 'zod';
import { logger } from './logger';

/**
 * Looks a nick up in Habbo's official public API (no key needed).
 * - found: the nick exists; `name` is the official spelling (upper/lower case).
 * - not-found: Habbo says there is no such user.
 * - unknown: Habbo did not answer or answered something unexpected. Callers accept the nick
 *   as typed in that case, so a Habbo outage never locks the team out.
 */
export type HabboLookup = (
  nick: string,
) => Promise<{ status: 'found'; name: string } | { status: 'not-found' } | { status: 'unknown' }>;

const userSchema = z.object({ name: z.string().min(1).max(64) });

export function habboPublicApi(hotel: HabboHotel): HabboLookup {
  return async (nick) => {
    try {
      const url = `https://www.habbo.${hotel}/api/public/users?name=${encodeURIComponent(nick)}`;
      const res = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'radio-tora-api' },
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      });
      if (res.status === 404) return { status: 'not-found' };
      if (!res.ok) throw new Error(`habbo_http_${res.status}`);
      const text = await res.text();
      if (text.length > 64 * 1024) throw new Error('habbo_response_too_large');
      const user = userSchema.safeParse(JSON.parse(text));
      if (!user.success) throw new Error('habbo_unexpected_shape');
      return { status: 'found', name: user.data.name };
    } catch (err) {
      logger.warn('habbo_lookup_failed', { error: String(err) });
      return { status: 'unknown' };
    }
  };
}
