import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HttpError } from '../../lib/errors';
import type { ApplicationsService } from './service';

/** POST /applications: public "Venha trabalhar conosco" form. */
export function applicationsRoutes(deps: {
  service: ApplicationsService;
  ipHashOf: (c: Context) => string;
}) {
  return new Hono().post(
    '/',
    bodyLimit({
      maxSize: 4 * 1024,
      onError: () => {
        throw new HttpError(413, 'Texto grande demais');
      },
    }),
    async (c) => {
      if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) {
        throw new HttpError(400, 'Envie JSON');
      }
      const body = await c.req.json().catch(() => {
        throw new HttpError(400, 'JSON inválido');
      });
      deps.service.create(body, deps.ipHashOf(c));
      return c.json({ ok: true }, 201);
    },
  );
}
