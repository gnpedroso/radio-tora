import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HttpError } from '../../lib/errors';
import type { LettersService } from './service';

export function lettersRoutes(deps: { service: LettersService; ipHashOf: (c: Context) => string }) {
  return new Hono().post(
    '/',
    bodyLimit({
      maxSize: 4 * 1024,
      onError: () => {
        throw new HttpError(413, 'Cartinha grande demais');
      },
    }),
    async (c) => {
      if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) {
        throw new HttpError(400, 'Envie JSON');
      }
      const body = await c.req.json().catch(() => {
        throw new HttpError(400, 'JSON inválido');
      });
      const letter = deps.service.create(body, deps.ipHashOf(c));
      // Resposta mínima: não devolvemos dados internos.
      return c.json({ ok: true, id: letter.id }, 201);
    },
  );
}
