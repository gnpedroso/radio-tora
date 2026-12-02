import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';
import { logger } from './logger';

export class HttpError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503,
    message: string,
    /** Seconds until the client may retry (sent as Retry-After and `retryAfter`). */
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

/** Never returns stack traces or internal details to the client. */
export function onError(err: Error, c: Context) {
  if (err instanceof HttpError) {
    if (err.retryAfter === undefined) return c.json({ error: err.message }, err.status);
    c.header('Retry-After', String(err.retryAfter));
    return c.json({ error: err.message, retryAfter: err.retryAfter }, err.status);
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return c.json({ error: first?.message ?? 'Dados inválidos' }, 400);
  }
  if (err instanceof HTTPException) {
    const status = err.status;
    const message = status === 413 ? 'Conteúdo grande demais' : 'Requisição inválida';
    return c.json({ error: message }, status);
  }
  logger.error('unhandled_error', { path: c.req.path, error: err.message, stack: err.stack });
  return c.json({ error: 'Erro interno. Tente de novo em instantes.' }, 500);
}
