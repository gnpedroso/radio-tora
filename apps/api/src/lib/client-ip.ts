import type { Context } from 'hono';
import { getConnInfo } from 'hono/bun';

/**
 * IP of the client that made the request.
 * X-Forwarded-For is trusted only when TRUST_PROXY=true, i.e. when the API sits
 * behind Caddy and its port is NOT exposed to the internet. Caddy overwrites that
 * header for untrusted clients, so the first value is the real IP.
 */
export function getClientIp(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const xff = c.req.header('x-forwarded-for');
    const first = xff?.split(',')[0]?.trim();
    if (first) return first;
  }
  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
}
