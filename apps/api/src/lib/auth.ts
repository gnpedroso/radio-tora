import type { Context, MiddlewareHandler } from 'hono';
import { safeEqual } from './crypto';
import { HttpError } from './errors';
import { logger } from './logger';

/**
 * Proteção das rotas /admin com token Bearer (fase 1).
 * Na fase 2 isso vira login de locutor com sessão.
 */
export function requireAdmin(adminToken: string, getIp: (c: Context) => string): MiddlewareHandler {
  return async (c, next) => {
    const header = c.req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token || !safeEqual(token, adminToken)) {
      logger.warn('admin_auth_failed', { path: c.req.path, ip: getIp(c) });
      throw new HttpError(401, 'Não autorizado');
    }
    await next();
  };
}
