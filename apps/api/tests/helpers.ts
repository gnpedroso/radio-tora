import { type AppDeps, createApp } from '../src/app';
import { openDatabase } from '../src/db/client';
import { loadEnv } from '../src/env';

export const ADMIN = 'a'.repeat(64);

export function setup(
  overrides: Record<string, string> = {},
  deps: Pick<AppDeps, 'notifier' | 'schedule' | 'discordOAuth' | 'habboLookup'> = {},
) {
  const env = loadEnv({
    NODE_ENV: 'test',
    ADMIN_TOKEN: ADMIN,
    IP_HASH_SECRET: 'b'.repeat(64),
    CORS_ORIGINS: 'https://radiotora.com.br',
    TRUST_PROXY: 'true',
    DATABASE_PATH: ':memory:',
    ...overrides,
  });
  const db = openDatabase(':memory:');
  // Tests never call Habbo for real: by default every nick "exists" as typed.
  const habboLookup: AppDeps['habboLookup'] = async (name) => ({ status: 'found', name });
  const ctx = createApp({ env, db, habboLookup, ...deps });
  return { ...ctx, db, env };
}

let ipCounter = 0;
export const freshIp = () => `10.0.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;

export function postLetter(app: ReturnType<typeof setup>['app'], body: unknown, ip = freshIp()) {
  return app.request('/letters', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });
}
