import type { Context } from 'hono';
import { getConnInfo } from 'hono/bun';

/**
 * IP de quem fez a requisição.
 * Só confiamos em X-Forwarded-For quando TRUST_PROXY=true, ou seja, quando a API
 * está atrás do Caddy e a porta dela NÃO está exposta na internet. O Caddy
 * sobrescreve esse cabeçalho para clientes não confiáveis, então o primeiro
 * valor é o IP real.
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
