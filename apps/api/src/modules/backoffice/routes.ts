import {
  letterListQuerySchema,
  letterStatusUpdateSchema,
  staffUpdateSchema,
} from '@radio-tora/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { HttpError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { noStore, requireStaff, type StaffEnv } from '../auth/middleware';
import type { AuthService } from '../auth/service';
import type { LettersRepository } from '../letters/repository';

const idParam = z.coerce.number().int().positive();

async function jsonBody(c: {
  req: { header(n: string): string | undefined; json(): Promise<unknown> };
}) {
  if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new HttpError(400, 'Envie JSON');
  }
  return c.req.json().catch(() => {
    throw new HttpError(400, 'JSON inválido');
  });
}

/**
 * /backoffice: team area. Session cookie required (see requireStaff).
 * - letters: admin and locutor
 * - staff (access management): admin only
 */
export function backofficeRoutes(deps: {
  auth: AuthService;
  letters: LettersRepository;
  sessionCookie: string;
}) {
  const anyStaff = requireStaff(deps.auth, deps.sessionCookie, ['admin', 'locutor']);
  const adminOnly = requireStaff(deps.auth, deps.sessionCookie, ['admin']);

  return new Hono<StaffEnv>()
    .use(noStore)
    .use(
      bodyLimit({
        maxSize: 8 * 1024,
        onError: () => {
          throw new HttpError(413, 'Conteúdo grande demais');
        },
      }),
    )
    .get('/letters', anyStaff, (c) => {
      const q = letterListQuerySchema.parse(c.req.query());
      return c.json({
        letters: deps.letters.list({ status: q.status, limit: q.limit, beforeId: q.before }),
        counts: deps.letters.countsByStatus(),
      });
    })
    .patch('/letters/:id', anyStaff, async (c) => {
      const id = idParam.parse(c.req.param('id'));
      const { status } = letterStatusUpdateSchema.parse(await jsonBody(c));
      if (!deps.letters.setStatus(id, status)) throw new HttpError(404, 'Cartinha não encontrada');
      logger.info('letter_status', { staffId: c.get('staff').id, letterId: id, status });
      return c.json({ ok: true });
    })
    .get('/staff', adminOnly, (c) => c.json({ staff: deps.auth.listStaff() }))
    .patch('/staff/:id', adminOnly, async (c) => {
      const id = idParam.parse(c.req.param('id'));
      const change = staffUpdateSchema.parse(await jsonBody(c));
      return c.json({ member: deps.auth.updateStaff(c.get('staff'), id, change) });
    });
}
