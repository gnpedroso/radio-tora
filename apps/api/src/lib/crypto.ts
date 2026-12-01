import { createHmac, timingSafeEqual } from 'node:crypto';

/** Guardamos só um hash do IP (com segredo), nunca o IP em texto puro (LGPD). */
export function hashIp(ip: string, secret: string): string {
  return createHmac('sha256', secret).update(ip).digest('hex').slice(0, 32);
}

/** Comparação em tempo constante para tokens (evita ataque de timing). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHmac('sha256', 'cmp').update(a).digest();
  const hb = createHmac('sha256', 'cmp').update(b).digest();
  return timingSafeEqual(ha, hb);
}
