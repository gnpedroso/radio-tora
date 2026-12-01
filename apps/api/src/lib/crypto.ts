import { createHmac, timingSafeEqual } from 'node:crypto';

/** Only a keyed hash of the IP is kept, never the plain IP (LGPD). */
export function hashIp(ip: string, secret: string): string {
  return createHmac('sha256', secret).update(ip).digest('hex').slice(0, 32);
}

/** Constant-time comparison for tokens (prevents timing attacks). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHmac('sha256', 'cmp').update(a).digest();
  const hb = createHmac('sha256', 'cmp').update(b).digest();
  return timingSafeEqual(ha, hb);
}
