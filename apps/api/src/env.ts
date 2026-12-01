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
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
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
