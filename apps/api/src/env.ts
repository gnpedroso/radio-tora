import { HABBO_HOTELS } from '@radio-tora/shared';
import { z } from 'zod';

const INTERNAL_HOSTS = new Set(['azuracast', 'host.docker.internal', 'localhost', '127.0.0.1']);

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const secret = (name: string) =>
  z
    .string()
    .min(32, `${name} must be at least 32 characters (use: openssl rand -hex 32)`)
    .refine(
      (v) => !v.startsWith('change-me') && !v.startsWith('troque-por'),
      `${name} still has the example value`,
    );

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    HOST: z.string().default('0.0.0.0'),
    DATABASE_PATH: z.string().default('./data/radio-tora.sqlite'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:5173')
      .transform((v) =>
        v
          .split(',')
          .map((o) => o.trim().replace(/\/$/, ''))
          .filter(Boolean),
      ),
    TRUST_PROXY: bool,
    ADMIN_TOKEN: secret('ADMIN_TOKEN'),
    IP_HASH_SECRET: secret('IP_HASH_SECRET'),
    AZURACAST_URL: z
      .string()
      .optional()
      .transform((v) => (v ? v.replace(/\/$/, '') : undefined))
      .pipe(z.url().optional()),
    AZURACAST_STATION: z
      .string()
      .regex(/^[a-z0-9_-]+$/i, 'Use only letters, digits, - and _')
      .default('radio_tora'),
    STREAM_URL: z
      .string()
      .optional()
      .transform((v) => v || undefined)
      .pipe(z.url().optional()),
    NOW_PLAYING_INTERVAL_MS: z.coerce.number().int().min(3000).max(120000).default(10000),
    TIMEZONE: z.string().default('America/Sao_Paulo'),
    AUTODJ_NAME: z.string().default('AutoDJ'),
    AUTODJ_SHOW: z.string().default('Tora Non-Stop'),
    DISCORD_WEBHOOK_URL: z
      .string()
      .optional()
      .transform((v) => v || undefined)
      .pipe(
        z
          .string()
          .regex(
            /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/,
            'Use a Discord webhook URL (https://discord.com/api/webhooks/...)',
          )
          .optional(),
      ),
    LETTER_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(90),

    // ---------- Backoffice (Discord login) ----------
    // Empty DISCORD_CLIENT_ID = backoffice login disabled.
    DISCORD_CLIENT_ID: z
      .string()
      .optional()
      .transform((v) => v || undefined)
      .pipe(
        z
          .string()
          .regex(/^\d{5,25}$/, 'Use the Application ID from Discord')
          .optional(),
      ),
    DISCORD_CLIENT_SECRET: z
      .string()
      .optional()
      .transform((v) => v || undefined),
    /** Public URL of this API (Discord redirects to {PUBLIC_API_URL}/auth/discord/callback). */
    PUBLIC_API_URL: z
      .string()
      .default('http://localhost:3000')
      .transform((v) => v.replace(/\/$/, ''))
      .pipe(z.url()),
    /** Where people land after logging in. */
    BACKOFFICE_URL: z
      .string()
      .default('http://localhost:5173/backoffice')
      .transform((v) => v.replace(/\/$/, ''))
      .pipe(z.url()),
    /** Discord user ids that are always active admins (first access and recovery). */
    BOOTSTRAP_ADMIN_DISCORD_IDS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.string().regex(/^\d{5,25}$/, 'Discord user ids are numbers'))),
    SESSION_DAYS: z.coerce.number().int().min(1).max(30).default(14),
    /** Hotel used to check team members' Habbo nicks (habbo.<hotel>). */
    HABBO_HOTEL: z.enum(HABBO_HOTELS).default('com.br'),
    /** Development only: /auth/dev/login?as=admin|locutor|pending without Discord. */
    AUTH_DEV_LOGIN: bool,
  })
  .superRefine((env, ctx) => {
    if (
      env.DISCORD_CLIENT_ID &&
      (!env.DISCORD_CLIENT_SECRET || env.DISCORD_CLIENT_SECRET.length < 16)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['DISCORD_CLIENT_SECRET'],
        message: 'Required when DISCORD_CLIENT_ID is set (Discord app > OAuth2 > Client Secret)',
      });
    }
    const backofficeOn = !!env.DISCORD_CLIENT_ID || env.AUTH_DEV_LOGIN;
    if (backofficeOn && !env.CORS_ORIGINS.includes(new URL(env.BACKOFFICE_URL).origin)) {
      ctx.addIssue({
        code: 'custom',
        path: ['BACKOFFICE_URL'],
        message: 'Its origin must be listed in CORS_ORIGINS',
      });
    }
    if (env.NODE_ENV !== 'production') return;
    if (env.AUTH_DEV_LOGIN) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_DEV_LOGIN'],
        message: 'Never enable the development login in production',
      });
    }
    for (const key of ['PUBLIC_API_URL', 'BACKOFFICE_URL'] as const) {
      if (backofficeOn && !env[key].startsWith('https://')) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'In production use https://' });
      }
    }
    for (const key of ['AZURACAST_URL', 'STREAM_URL'] as const) {
      const value = env[key];
      // Exception: internal call on the VPS itself (API -> AzuraCast over the Docker network).
      const internal =
        key === 'AZURACAST_URL' && value && INTERNAL_HOSTS.has(new URL(value).hostname);
      if (value && !internal && !value.startsWith('https://')) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'In production use https://' });
      }
    }
    if (env.CORS_ORIGINS.some((o) => o === '*' || !o.startsWith('https://'))) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'In production list only https:// origins (never *)',
      });
    }
  });

export type Env = z.infer<typeof schema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid configuration:\n${issues.join('\n')}`);
  }
  return parsed.data;
}
