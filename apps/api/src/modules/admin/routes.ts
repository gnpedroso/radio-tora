import { letterStatusSchema, teamMemberSchema } from '@radio-tora/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { HttpError } from '../../lib/errors';
import type { LettersRepository } from '../letters/repository';
import type { TeamRepository } from '../team/repository';

const listQuery = z.object({
  status: letterStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.coerce.number().int().positive().optional(),
});

const idParam = z.coerce.number().int().positive();
const statusBody = z.object({ status: letterStatusSchema });

const text = (max: number) => z.string().trim().min(1).max(max);
const teamBody = z.object({
  members: z
    .array(
      teamMemberSchema.omit({ id: true }).extend({
        nick: text(32),
        role: text(32),
        show: z
          .string()
          .trim()
          .max(40)
          .nullish()
          .transform((s) => s || null),
      }),
    )
    .max(100),
});

/**
 * Admin routes, protected by ADMIN_TOKEN (used from the terminal).
 * The schedule is NOT here: it is built in AzuraCast.
 */
export function adminRoutes(deps: { letters: LettersRepository; team: TeamRepository }) {
  return new Hono()
    .use(
      bodyLimit({
        maxSize: 64 * 1024,
        onError: () => {
          throw new HttpError(413, 'Conteúdo grande demais');
        },
      }),
    )
    .use(async (c, next) => {
      await next();
      c.header('Cache-Control', 'no-store');
    })
    .get('/letters', (c) => {
      const q = listQuery.parse(c.req.query());
      return c.json({
        letters: deps.letters.list({ status: q.status, limit: q.limit, beforeId: q.before }),
      });
    })
    .patch('/letters/:id', async (c) => {
      const id = idParam.parse(c.req.param('id'));
      const { status } = statusBody.parse(await c.req.json());
      if (!deps.letters.setStatus(id, status)) throw new HttpError(404, 'Cartinha não encontrada');
      return c.json({ ok: true });
    })
    .put('/team', async (c) => {
      const { members } = teamBody.parse(await c.req.json());
      deps.team.replaceAll(members);
      return c.json({ ok: true, members: deps.team.all() });
    });
}
