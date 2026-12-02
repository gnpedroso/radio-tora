import { habboNickUpdateSchema, INVITE_TOKEN_REGEX, meSchema } from '@radio-tora/shared';
import { type Context, Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { HttpError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import type { DiscordOAuth } from './discord-oauth';
import { cookieNames, noStore, requireStaff, type StaffEnv } from './middleware';
import type { AuthRepository } from './repository';
import { type AuthService, type LoginResult, newToken, toPublic } from './service';

const callbackQuery = z.object({
  code: z.string().min(1).max(200).optional(),
  state: z.string().min(1).max(200).optional(),
  error: z.string().max(100).optional(),
});

type Deps = {
  auth: AuthService;
  repo: AuthRepository;
  discord?: DiscordOAuth;
  secure: boolean;
  sessionDays: number;
  backofficeUrl: string;
  devLogin: boolean;
};

/**
 * /auth: Discord login, session check and logout.
 * Failures always end on the backoffice page with a short code (?erro=...), never details.
 * An invite link sends people to /auth/discord/login?convite=<token>; the token travels in the
 * short-lived state cookie (never in Discord's URL) and is used after Discord confirms who they are.
 */
export function authRoutes(deps: Deps) {
  const names = cookieNames(deps.secure);
  const back = (erro?: string) =>
    erro ? `${deps.backofficeUrl}?erro=${erro}` : deps.backofficeUrl;

  const setSession = (c: Parameters<typeof setCookie>[0], token: string) =>
    setCookie(c, names.session, token, {
      httpOnly: true,
      secure: deps.secure,
      sameSite: 'Strict',
      path: '/',
      maxAge: deps.sessionDays * 24 * 60 * 60,
    });

  /** Session on success; otherwise back to the login screen with the reason. */
  const finish = (c: Context, result: LoginResult) => {
    if (result.kind === 'no-access') return c.redirect(back('sem-acesso'), 302);
    if (result.kind === 'invalid-invite') return c.redirect(back('convite-invalido'), 302);
    setSession(c, result.token);
    return c.redirect(back(), 302);
  };

  const app = new Hono<StaffEnv>()
    .use(noStore)
    .get('/discord/login', (c) => {
      // Not configured yet: back to the login screen with a friendly message, never raw JSON.
      if (!deps.discord) return c.redirect(back('indisponivel'), 302);
      const invite = c.req.query('convite');
      if (invite !== undefined && !INVITE_TOKEN_REGEX.test(invite)) {
        return c.redirect(back('convite-invalido'), 302);
      }
      const state = newToken();
      // "<state>.<invite>": base64url never contains a dot.
      setCookie(c, names.oauth, invite ? `${state}.${invite}` : state, {
        httpOnly: true,
        secure: deps.secure,
        sameSite: 'Lax', // must survive the top-level redirect back from discord.com
        path: '/auth/discord',
        maxAge: 600,
      });
      return c.redirect(deps.discord.authorizeUrl(state), 302);
    })
    .get('/discord/callback', async (c) => {
      const q = callbackQuery.safeParse(c.req.query());
      const [expected, invite] = (getCookie(c, names.oauth) ?? '').split('.');
      deleteCookie(c, names.oauth, { path: '/auth/discord', secure: deps.secure });
      if (!deps.discord || !q.success) return c.redirect(back('login'), 302);
      if (q.data.error) return c.redirect(back('cancelado'), 302);
      // The state must match the cookie set when the login started (stops forged callbacks).
      if (!q.data.code || !q.data.state || !expected || q.data.state !== expected) {
        logger.warn('auth_state_mismatch');
        return c.redirect(back('login'), 302);
      }

      let result: LoginResult;
      try {
        result = deps.auth.login(
          await deps.discord.profileFromCode(q.data.code),
          invite || undefined,
        );
      } catch (err) {
        logger.warn('auth_discord_failed', { error: String(err) });
        return c.redirect(back('login'), 302);
      }
      return finish(c, result);
    })
    .get('/me', requireStaff(deps.auth, names.session), (c) =>
      c.json(meSchema.parse({ user: toPublic(c.get('staff')) })),
    )
    .put('/me/habbo', requireStaff(deps.auth, names.session), async (c) => {
      if (!c.req.header('content-type')?.toLowerCase().startsWith('application/json')) {
        throw new HttpError(400, 'Envie JSON');
      }
      const raw = await c.req.json().catch(() => {
        throw new HttpError(400, 'JSON inválido');
      });
      const { habboNick } = habboNickUpdateSchema.parse(raw);
      const user = await deps.auth.setHabboNick(c.get('staff'), habboNick);
      return c.json(meSchema.parse({ user }));
    })
    .post('/logout', (c) => {
      const token = getCookie(c, names.session);
      if (token) deps.auth.logout(token);
      deleteCookie(c, names.session, { path: '/', secure: deps.secure });
      return c.json({ ok: true });
    })
    .post('/logout-all', requireStaff(deps.auth, names.session), (c) => {
      deps.auth.logoutEverywhere(c.get('staff').id);
      deleteCookie(c, names.session, { path: '/', secure: deps.secure });
      return c.json({ ok: true });
    });

  // Development only (refused in production by env validation): log in without Discord.
  // as=admin|locutor: fixed test accounts. as=convidado&convite=<token>: a brand-new person
  // using an invite link (tests the whole invite flow locally).
  if (deps.devLogin) {
    let guests = 0;
    app.get('/dev/login', (c) => {
      const as = z.enum(['admin', 'locutor', 'convidado']).catch('admin').parse(c.req.query('as'));
      if (as === 'convidado') {
        guests += 1;
        const id = `2${String(Date.now()).padStart(17, '0')}`.slice(0, 18);
        const invite = c.req.query('convite');
        return finish(
          c,
          deps.auth.login(
            { id, name: `Convidado de Teste ${guests}`, avatarHash: null },
            invite && INVITE_TOKEN_REGEX.test(invite) ? invite : undefined,
          ),
        );
      }
      const who = {
        admin: { id: '100000000000000001', name: 'Admin de Teste' },
        locutor: { id: '100000000000000002', name: 'Locutor de Teste' },
      }[as];
      let staff = deps.repo.findByDiscordId(who.id);
      if (!staff) {
        staff = deps.repo.insert({
          discordId: who.id,
          name: who.name,
          avatarHash: null,
          role: as,
          status: 'active',
        });
      }
      if (staff.status !== 'active') return c.redirect(back('sem-acesso'), 302);
      setSession(c, deps.auth.startSession(staff.id));
      return c.redirect(back(), 302);
    });
  }

  return app;
}
