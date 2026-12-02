import {
  applicationListSchema,
  applicationStatusSchema,
  applicationStatusUpdateSchema,
  inviteCreateSchema,
  letterListQuerySchema,
  letterStatusUpdateSchema,
  type RadioEventInput,
  type SupporterInput,
  staffUpdateSchema,
  type TeamMemberInput,
  teamOrderSchema,
} from '@radio-tora/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { HttpError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import type { ApplicationsRepository } from '../applications/repository';
import { noStore, requireStaff, type StaffEnv } from '../auth/middleware';
import type { AuthService } from '../auth/service';
import type { EventsService } from '../events/service';
import type { LettersRepository } from '../letters/repository';
import type { SupportersService } from '../supporters/service';
import type { TeamService } from '../team/service';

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
 * - staff and invites (access management), team and events: admin only
 * Every change is logged with the admin's id (no content, no IP).
 */
export function backofficeRoutes(deps: {
  auth: AuthService;
  letters: LettersRepository;
  sessionCookie: string;
  backofficeUrl: string;
  team: TeamService;
  events: EventsService;
  supporters: SupportersService;
  applications: ApplicationsRepository;
}) {
  const anyStaff = requireStaff(deps.auth, deps.sessionCookie, ['admin', 'locutor']);
  const adminOnly = requireStaff(deps.auth, deps.sessionCookie, ['admin']);

  return (
    new Hono<StaffEnv>()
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
        if (!deps.letters.setStatus(id, status))
          throw new HttpError(404, 'Cartinha não encontrada');
        logger.info('letter_status', { staffId: c.get('staff').id, letterId: id, status });
        return c.json({ ok: true });
      })
      .get('/staff', adminOnly, (c) => c.json({ staff: deps.auth.listStaff() }))
      .patch('/staff/:id', adminOnly, async (c) => {
        const id = idParam.parse(c.req.param('id'));
        const change = staffUpdateSchema.parse(await jsonBody(c));
        return c.json({ member: deps.auth.updateStaff(c.get('staff'), id, change) });
      })
      .get('/invites', adminOnly, (c) => c.json({ invites: deps.auth.listInvites() }))
      .post('/invites', adminOnly, async (c) => {
        const { role } = inviteCreateSchema.parse(await jsonBody(c));
        const { invite, token } = deps.auth.createInvite(c.get('staff'), role);
        // The token goes after "#": browsers never send it to servers or in Referer headers.
        return c.json({ invite, url: `${deps.backofficeUrl}/convite#${token}` }, 201);
      })
      .delete('/invites/:id', adminOnly, (c) => {
        deps.auth.revokeInvite(c.get('staff'), idParam.parse(c.req.param('id')));
        return c.json({ ok: true });
      })
      // ---------- team shown on the website ----------
      .get('/team', adminOnly, (c) => c.json({ members: deps.team.list() }))
      .post('/team', adminOnly, async (c) => {
        const member = await deps.team.add((await jsonBody(c)) as TeamMemberInput);
        logger.info('team_added', { staffId: c.get('staff').id, memberId: member.id });
        return c.json({ member }, 201);
      })
      .patch('/team/:id', adminOnly, async (c) => {
        const id = idParam.parse(c.req.param('id'));
        const member = await deps.team.update(id, (await jsonBody(c)) as TeamMemberInput);
        logger.info('team_updated', { staffId: c.get('staff').id, memberId: id });
        return c.json({ member });
      })
      .delete('/team/:id', adminOnly, (c) => {
        const id = idParam.parse(c.req.param('id'));
        deps.team.remove(id);
        logger.info('team_removed', { staffId: c.get('staff').id, memberId: id });
        return c.json({ ok: true });
      })
      .put('/team/order', adminOnly, async (c) => {
        const { ids } = teamOrderSchema.parse(await jsonBody(c));
        return c.json({ members: deps.team.reorder(ids) });
      })
      // ---------- upcoming events ----------
      .get('/events', adminOnly, (c) => c.json(deps.events.adminList()))
      .post('/events', adminOnly, async (c) => {
        const event = deps.events.add((await jsonBody(c)) as RadioEventInput);
        logger.info('event_added', { staffId: c.get('staff').id, eventId: event.id });
        return c.json({ event }, 201);
      })
      .patch('/events/:id', adminOnly, async (c) => {
        const id = idParam.parse(c.req.param('id'));
        const event = deps.events.update(id, (await jsonBody(c)) as RadioEventInput);
        logger.info('event_updated', { staffId: c.get('staff').id, eventId: id });
        return c.json({ event });
      })
      .delete('/events/:id', adminOnly, (c) => {
        const id = idParam.parse(c.req.param('id'));
        deps.events.remove(id);
        logger.info('event_removed', { staffId: c.get('staff').id, eventId: id });
        return c.json({ ok: true });
      })
      // ---------- top supporters (Habbo coins; amounts only here) ----------
      .get('/supporters', adminOnly, (c) => c.json({ supporters: deps.supporters.list() }))
      .post('/supporters', adminOnly, async (c) => {
        const supporter = await deps.supporters.add((await jsonBody(c)) as SupporterInput);
        logger.info('supporter_added', { staffId: c.get('staff').id, supporterId: supporter.id });
        return c.json({ supporter }, 201);
      })
      .patch('/supporters/:id', adminOnly, async (c) => {
        const id = idParam.parse(c.req.param('id'));
        const supporter = await deps.supporters.update(id, (await jsonBody(c)) as SupporterInput);
        logger.info('supporter_updated', { staffId: c.get('staff').id, supporterId: id });
        return c.json({ supporter });
      })
      .delete('/supporters/:id', adminOnly, (c) => {
        const id = idParam.parse(c.req.param('id'));
        deps.supporters.remove(id);
        logger.info('supporter_removed', { staffId: c.get('staff').id, supporterId: id });
        return c.json({ ok: true });
      })
      // ---------- "Venha trabalhar conosco" ----------
      .get('/applications', adminOnly, (c) => {
        const status = applicationStatusSchema.optional().parse(c.req.query('status') || undefined);
        return c.json(
          applicationListSchema.parse({
            applications: deps.applications.list(status, 100),
            counts: deps.applications.countsByStatus(),
          }),
        );
      })
      .patch('/applications/:id', adminOnly, async (c) => {
        const id = idParam.parse(c.req.param('id'));
        const { status } = applicationStatusUpdateSchema.parse(await jsonBody(c));
        if (!deps.applications.setStatus(id, status)) {
          throw new HttpError(404, 'Candidatura não encontrada');
        }
        return c.json({ ok: true });
      })
      .delete('/applications/:id', adminOnly, (c) => {
        const id = idParam.parse(c.req.param('id'));
        if (!deps.applications.remove(id)) throw new HttpError(404, 'Candidatura não encontrada');
        logger.info('application_removed', { staffId: c.get('staff').id, applicationId: id });
        return c.json({ ok: true });
      })
  );
}
