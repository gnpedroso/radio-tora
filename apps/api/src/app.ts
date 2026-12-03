import { type Context, Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import type { DB } from './db/client';
import type { Env } from './env';
import { requireAdmin } from './lib/auth';
import { getClientIp } from './lib/client-ip';
import { hashIp } from './lib/crypto';
import { onError } from './lib/errors';
import { type HabboLookup, habboPublicApi } from './lib/habbo';
import { logger } from './lib/logger';
import { RateLimiter, rateLimit } from './lib/rate-limit';
import { adminRoutes } from './modules/admin/routes';
import { ApplicationsRepository } from './modules/applications/repository';
import { applicationsRoutes } from './modules/applications/routes';
import { ApplicationsService } from './modules/applications/service';
import { type DiscordOAuth, DiscordOAuthClient } from './modules/auth/discord-oauth';
import { cookieNames, requireOwnOrigin } from './modules/auth/middleware';
import { AuthRepository } from './modules/auth/repository';
import { authRoutes } from './modules/auth/routes';
import { AuthService } from './modules/auth/service';
import { backofficeRoutes } from './modules/backoffice/routes';
import { EventsRepository } from './modules/events/repository';
import { eventsRoutes } from './modules/events/routes';
import { EventsService } from './modules/events/service';
import { healthRoutes } from './modules/health/routes';
import { DiscordNotifier, type LetterNotifier } from './modules/letters/discord';
import { LettersRepository } from './modules/letters/repository';
import { lettersRoutes } from './modules/letters/routes';
import { LettersService } from './modules/letters/service';
import { nowPlayingRoutes } from './modules/now-playing/routes';
import { NowPlayingService } from './modules/now-playing/service';
import { scheduleRoutes } from './modules/schedule/routes';
import { ScheduleService } from './modules/schedule/service';
import { SupportersRepository } from './modules/supporters/repository';
import { supportersRoutes } from './modules/supporters/routes';
import { SupportersService } from './modules/supporters/service';
import { TeamRepository } from './modules/team/repository';
import { teamRoutes } from './modules/team/routes';
import { TeamService } from './modules/team/service';

const MINUTE = 60_000;

export type AppDeps = {
  env: Env;
  db: DB;
  nowPlaying?: NowPlayingService;
  schedule?: ScheduleService;
  notifier?: LetterNotifier;
  /** Tests inject a fake Discord; production builds the real client from the env. */
  discordOAuth?: DiscordOAuth;
  /** Tests inject a fake Habbo lookup; production uses Habbo's public API. */
  habboLookup?: HabboLookup;
};

/** Builds the application. Kept apart from the server so tests can use it. */
export function createApp({
  env,
  db,
  nowPlaying,
  schedule: scheduleOverride,
  notifier,
  discordOAuth,
  habboLookup,
}: AppDeps) {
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
  const habbo = habboLookup ?? habboPublicApi(env.HABBO_HOTEL);
  const authRepo = new AuthRepository(db);
  const auth = new AuthService(
    authRepo,
    {
      bootstrapAdminIds: env.BOOTSTRAP_ADMIN_DISCORD_IDS,
      sessionDays: env.SESSION_DAYS,
    },
    habbo,
  );
  const oauth =
    discordOAuth ??
    (env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET
      ? new DiscordOAuthClient({
          clientId: env.DISCORD_CLIENT_ID,
          clientSecret: env.DISCORD_CLIENT_SECRET,
          redirectUri: `${env.PUBLIC_API_URL}/auth/discord/callback`,
        })
      : undefined);
  const eventsRepo = new EventsRepository(db);
  const teamService = new TeamService(team, habbo);
  const eventsService = new EventsService(eventsRepo, env.TIMEZONE);
  const supportersService = new SupportersService(new SupportersRepository(db), habbo);
  const applicationsRepo = new ApplicationsRepository(db);
  const applicationsService = new ApplicationsService(applicationsRepo);
  const secureCookies = env.NODE_ENV === 'production';
  const cookies = cookieNames(secureCookies);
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
      undefined,
      (nick) => team.showOf(nick),
    );

  const ipOf = (c: Context) => getClientIp(c, env.TRUST_PROXY);
  const ipHashOf = (c: Context) => hashIp(ipOf(c), env.IP_HASH_SECRET);

  const limiters = {
    global: new RateLimiter(MINUTE, 600), // generous because of CGNAT
    letters: new RateLimiter(10 * MINUTE, 3),
    lettersDaily: new RateLimiter(24 * 60 * MINUTE, 20),
    admin: new RateLimiter(MINUTE, 30),
    auth: new RateLimiter(10 * MINUTE, 30),
    applications: new RateLimiter(60 * MINUTE, 5),
    backoffice: new RateLimiter(MINUTE, 120),
  };

  const app = new Hono();

  app.onError(onError);
  app.notFound((c) => c.json({ error: 'Não encontrado' }, 404));

  // Lean log: no plain-text IP, no request body. Successful, fast reads are not logged
  // (listeners poll now-playing all day); errors, changes and slow requests are.
  app.use(async (c, next) => {
    const started = performance.now();
    await next();
    const ms = performance.now() - started;
    const quietRead = c.req.method === 'GET' && c.res.status < 400 && ms < 1000;
    if (c.req.path === '/health' || quietRead) return;
    logger.info('request', {
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Math.round(ms),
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
      allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
      // The backoffice sends its session cookie; only the exact origins above may do that.
      credentials: true,
      maxAge: 600,
    }),
  );

  app.use(rateLimit(limiters.global, ipOf, 'Muitas requisições. Respira e tenta de novo.'));

  app.route('/health', healthRoutes(db, np));
  app.route('/now-playing', nowPlayingRoutes(np, ipOf));
  app.route('/schedule', scheduleRoutes(schedule, env.TIMEZONE));
  app.route('/team', teamRoutes(team));
  app.route('/events', eventsRoutes(eventsRepo, env.TIMEZONE));
  app.route('/supporters', supportersRoutes(supportersService));

  app.use(
    '/applications',
    rateLimit(limiters.applications, ipOf, 'Muitas tentativas. Tenta de novo mais tarde.'),
  );
  app.route('/applications', applicationsRoutes({ service: applicationsService, ipHashOf }));

  app.use('/letters', rateLimit(limiters.letters, ipOf));
  app.use(
    '/letters',
    rateLimit(limiters.lettersDaily, ipOf, 'Você já mandou muitas cartinhas hoje.'),
  );
  app.route('/letters', lettersRoutes({ service: lettersService, ipHashOf }));

  app.use('/auth/*', rateLimit(limiters.auth, ipOf));
  app.use('/auth/*', requireOwnOrigin(env.CORS_ORIGINS));
  app.route(
    '/auth',
    authRoutes({
      auth,
      repo: authRepo,
      discord: oauth,
      secure: secureCookies,
      sessionDays: env.SESSION_DAYS,
      backofficeUrl: env.BACKOFFICE_URL,
      devLogin: env.NODE_ENV === 'development' && env.AUTH_DEV_LOGIN,
    }),
  );

  app.use('/backoffice/*', rateLimit(limiters.backoffice, ipOf));
  app.use('/backoffice/*', requireOwnOrigin(env.CORS_ORIGINS));
  app.route(
    '/backoffice',
    backofficeRoutes({
      auth,
      letters,
      sessionCookie: cookies.session,
      backofficeUrl: env.BACKOFFICE_URL,
      team: teamService,
      events: eventsService,
      supporters: supportersService,
      applications: applicationsRepo,
    }),
  );

  app.use('/admin/*', rateLimit(limiters.admin, ipOf));
  app.use('/admin/*', requireAdmin(env.ADMIN_TOKEN, ipHashOf));
  app.route('/admin', adminRoutes({ letters, team }));

  const shutdown = () => {
    np.stop();
    for (const l of Object.values(limiters)) l.stop();
  };

  return {
    app,
    nowPlaying: np,
    letters,
    authRepo,
    applications: applicationsRepo,
    schedule,
    discord,
    shutdown,
  };
}
