import { type Context, Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import type { DB } from './db/client';
import type { Env } from './env';
import { requireAdmin } from './lib/auth';
import { getClientIp } from './lib/client-ip';
import { hashIp } from './lib/crypto';
import { onError } from './lib/errors';
import { logger } from './lib/logger';
import { RateLimiter, rateLimit } from './lib/rate-limit';
import { adminRoutes } from './modules/admin/routes';
import { healthRoutes } from './modules/health/routes';
import { DiscordNotifier, type LetterNotifier } from './modules/letters/discord';
import { LettersRepository } from './modules/letters/repository';
import { lettersRoutes } from './modules/letters/routes';
import { LettersService } from './modules/letters/service';
import { nowPlayingRoutes } from './modules/now-playing/routes';
import { NowPlayingService } from './modules/now-playing/service';
import { rankingRoutes } from './modules/ranking/routes';
import { scheduleRoutes } from './modules/schedule/routes';
import { ScheduleService } from './modules/schedule/service';
import { TeamRepository } from './modules/team/repository';
import { teamRoutes } from './modules/team/routes';

const MINUTE = 60_000;

export type AppDeps = {
  env: Env;
  db: DB;
  nowPlaying?: NowPlayingService;
  schedule?: ScheduleService;
  notifier?: LetterNotifier;
};

/** Monta a aplicação. Separado do servidor para facilitar os testes. */
export function createApp({ env, db, nowPlaying, schedule: scheduleOverride, notifier }: AppDeps) {
  const schedule =
    scheduleOverride ??
    new ScheduleService({
      azuracastUrl: env.AZURACAST_URL,
      station: env.AZURACAST_STATION,
      timeZone: env.TIMEZONE,
      autoDjName: env.AUTODJ_NAME,
    });
  const team = new TeamRepository(db);
  const letters = new LettersRepository(db);
  const discord =
    notifier ??
    (env.DISCORD_WEBHOOK_URL ? new DiscordNotifier(env.DISCORD_WEBHOOK_URL) : undefined);
  const lettersService = new LettersService(letters, discord);
  const np =
    nowPlaying ??
    new NowPlayingService(
      {
        azuracastUrl: env.AZURACAST_URL,
        station: env.AZURACAST_STATION,
        streamUrl: env.STREAM_URL,
        intervalMs: env.NOW_PLAYING_INTERVAL_MS,
        autoDjName: env.AUTODJ_NAME,
        autoDjShow: env.AUTODJ_SHOW,
      },
      schedule,
    );

  const ipOf = (c: Context) => getClientIp(c, env.TRUST_PROXY);
  const ipHashOf = (c: Context) => hashIp(ipOf(c), env.IP_HASH_SECRET);

  const limiters = {
    global: new RateLimiter(MINUTE, 600), // folgado por causa do CGNAT
    letters: new RateLimiter(10 * MINUTE, 3),
    lettersDaily: new RateLimiter(24 * 60 * MINUTE, 20),
    admin: new RateLimiter(MINUTE, 30),
  };

  const app = new Hono();

  app.onError(onError);
  app.notFound((c) => c.json({ error: 'Não encontrado' }, 404));

  // Log enxuto: sem IP em texto puro, sem corpo da requisição.
  app.use(async (c, next) => {
    const started = performance.now();
    await next();
    if (c.req.path === '/health') return;
    logger.info('request', {
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Math.round(performance.now() - started),
    });
  });

  app.use(
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      strictTransportSecurity: 'max-age=63072000; includeSubDomains; preload',
      referrerPolicy: 'no-referrer',
      crossOriginResourcePolicy: 'cross-origin',
    }),
  );

  app.use(
    cors({
      origin: (origin) => (env.CORS_ORIGINS.includes(origin) ? origin : null),
      allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
      credentials: false,
      maxAge: 600,
    }),
  );

  app.use(rateLimit(limiters.global, ipOf, 'Muitas requisições. Respira e tenta de novo.'));

  app.route('/health', healthRoutes(db, np));
  app.route('/now-playing', nowPlayingRoutes(np, ipOf));
  app.route('/schedule', scheduleRoutes(schedule, env.TIMEZONE));
  app.route('/team', teamRoutes(team));
  app.route('/ranking', rankingRoutes(letters));

  app.use('/letters', rateLimit(limiters.letters, ipOf));
  app.use(
    '/letters',
    rateLimit(limiters.lettersDaily, ipOf, 'Você já mandou muitas cartinhas hoje.'),
  );
  app.route('/letters', lettersRoutes({ service: lettersService, ipHashOf }));

  app.use('/admin/*', rateLimit(limiters.admin, ipOf));
  app.use('/admin/*', requireAdmin(env.ADMIN_TOKEN, ipHashOf));
  app.route('/admin', adminRoutes({ letters, team }));

  const shutdown = () => {
    np.stop();
    for (const l of Object.values(limiters)) l.stop();
  };

  return { app, nowPlaying: np, letters, schedule, discord, shutdown };
}
