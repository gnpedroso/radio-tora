import { meSchema } from '@radio-tora/shared';
import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { HttpError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import type { DiscordOAuth } from './discord-oauth';
import { cookieNames, noStore, requireStaff, type StaffEnv } from './middleware';
import type { AuthRepository } from './repository';
import { type AuthService, newToken, toPublic } from './service';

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

  const app = new Hono<StaffEnv>()
    .use(noStore)
    .get('/discord/login', (c) => {
      if (!deps.discord) throw new HttpError(503, 'Login com Discord ainda não configurado.');
      const state = newToken();
      setCookie(c, names.oauth, state, {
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
      const expected = getCookie(c, names.oauth);
      deleteCookie(c, names.oauth, { path: '/auth/discord', secure: deps.secure });
      if (!deps.discord || !q.success) return c.redirect(back('login'), 302);
      if (q.data.error) return c.redirect(back('cancelado'), 302);
      // The state must match the cookie set when the login started (stops forged callbacks).
      if (!q.data.code || !q.data.state || !expected || q.data.state !== expected) {
        logger.warn('auth_state_mismatch');
        return c.redirect(back('login'), 302);
      }

      let result: ReturnType<AuthService['login']>;
      try {
        result = deps.auth.login(await deps.discord.profileFromCode(q.data.code));
      } catch (err) {
        logger.warn('auth_discord_failed', { error: String(err) });
        return c.redirect(back('login'), 302);
      }
      if (result.kind === 'pending') return c.redirect(back('pendente'), 302);
      if (result.kind === 'disabled') return c.redirect(back('sem-acesso'), 302);
      setSession(c, result.token);
      return c.redirect(back(), 302);
    })
    .get('/me', requireStaff(deps.auth, names.session), (c) =>
      c.json(meSchema.parse({ user: toPublic(c.get('staff')) })),
    )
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
  if (deps.devLogin) {
    const fake = {
      admin: { id: '100000000000000001', name: 'Admin de Teste', role: 'admin' },
      locutor: { id: '100000000000000002', name: 'Locutor de Teste', role: 'locutor' },
      pending: { id: '100000000000000003', name: 'Pedido de Teste', role: null },
    } as const;
    app.get('/dev/login', (c) => {
      const as = z.enum(['admin', 'locutor', 'pending']).catch('admin').parse(c.req.query('as'));
      const who = fake[as];
      let staff = deps.repo.findByDiscordId(who.id);
      if (!staff) {
        staff = deps.repo.insert({
          discordId: who.id,
          name: who.name,
          avatarHash: null,
          role: who.role,
          status: who.role ? 'active' : 'pending',
        });
      }
      if (staff.status !== 'active') return c.redirect(back('pendente'), 302);
      setSession(c, deps.auth.startSession(staff.id));
      return c.redirect(back(), 302);
    });
  }

  return app;
}
