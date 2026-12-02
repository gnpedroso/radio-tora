import { afterEach, describe, expect, test } from 'bun:test';
import { loadEnv } from '../src/env';
import type { DiscordOAuth, DiscordProfile } from '../src/modules/auth/discord-oauth';
import { AuthRepository } from '../src/modules/auth/repository';
import { MAX_PENDING } from '../src/modules/auth/service';
import { ADMIN, freshIp, postLetter, setup } from './helpers';

const ORIGIN = 'https://radiotora.com.br';
const BOOT_ID = '111111111111111111';
const people: Record<string, DiscordProfile> = {
  boot: { id: BOOT_ID, name: 'Dona da Rádio', avatarHash: null },
  ana: { id: '222222222222222222', name: 'Ana', avatarHash: 'a'.repeat(32) },
  bia: { id: '333333333333333333', name: 'Bia', avatarHash: null },
};

/** Fake Discord: the "code" is the key of `people`; "boom" simulates a Discord failure. */
const fakeDiscord: DiscordOAuth = {
  authorizeUrl: (state) => `https://discord.example/authorize?state=${state}`,
  profileFromCode: async (code) => {
    const p = people[code];
    if (!p) throw new Error('discord down');
    return p;
  },
};

let ctx: ReturnType<typeof setup>;
afterEach(() => ctx?.shutdown());

const start = () =>
  setup(
    {
      BOOTSTRAP_ADMIN_DISCORD_IDS: BOOT_ID,
      BACKOFFICE_URL: `${ORIGIN}/backoffice`,
    },
    { discordOAuth: fakeDiscord },
  );

/** Runs the whole Discord login and returns the session cookie ("name=value") or null. */
async function login(who: string): Promise<{ cookie: string | null; location: string }> {
  const ip = freshIp();
  const begin = await ctx.app.request('/auth/discord/login', {
    headers: { 'x-forwarded-for': ip },
  });
  const oauthCookie = begin.headers.getSetCookie()[0]?.split(';')[0] ?? '';
  const state = new URL(begin.headers.get('location') ?? '').searchParams.get('state');
  const done = await ctx.app.request(`/auth/discord/callback?code=${who}&state=${state}`, {
    headers: { cookie: oauthCookie, 'x-forwarded-for': ip },
  });
  const session = done.headers
    .getSetCookie()
    .find((c) => c.startsWith('rt_session=') && !c.startsWith('rt_session=;'));
  return { cookie: session?.split(';')[0] ?? null, location: done.headers.get('location') ?? '' };
}

const call = (path: string, cookie: string | null, init: RequestInit = {}) =>
  ctx.app.request(path, {
    ...init,
    headers: {
      'x-forwarded-for': freshIp(),
      origin: ORIGIN,
      ...(cookie ? { cookie } : {}),
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers,
    },
  });

const staffId = (name: string) =>
  new AuthRepository(ctx.db).list().find((s) => s.name === name)?.id ?? 0;

describe('Discord login', () => {
  test('starts with a state cookie and a redirect to Discord', async () => {
    ctx = start();
    const res = await ctx.app.request('/auth/discord/login');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toStartWith('https://discord.example/authorize?state=');
    const cookie = res.headers.getSetCookie()[0] ?? '';
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
  });

  test('rejects a callback whose state does not match', async () => {
    ctx = start();
    const res = await ctx.app.request('/auth/discord/callback?code=boot&state=forged', {
      headers: { cookie: 'rt_oauth=other' },
    });
    expect(res.headers.get('location')).toBe(`${ORIGIN}/backoffice?erro=login`);
    expect(res.headers.getSetCookie().some((c) => c.startsWith('rt_session=x'))).toBe(false);
  });

  test('a Discord failure ends on the login error, without a session', async () => {
    ctx = start();
    const r = await login('boom');
    expect(r.cookie).toBeNull();
    expect(r.location).toEndWith('?erro=login');
  });

  test('unknown people become a pending request, without a session', async () => {
    ctx = start();
    const r = await login('ana');
    expect(r.cookie).toBeNull();
    expect(r.location).toEndWith('?erro=pendente');
    expect(new AuthRepository(ctx.db).list()[0]?.status).toBe('pending');
  });

  test('bootstrap admin gets a strict HttpOnly session and /auth/me', async () => {
    ctx = start();
    const ip = freshIp();
    const begin = await ctx.app.request('/auth/discord/login', {
      headers: { 'x-forwarded-for': ip },
    });
    const state = new URL(begin.headers.get('location') ?? '').searchParams.get('state');
    const done = await ctx.app.request(`/auth/discord/callback?code=boot&state=${state}`, {
      headers: {
        cookie: begin.headers.getSetCookie()[0]?.split(';')[0] ?? '',
        'x-forwarded-for': ip,
      },
    });
    const raw = done.headers.getSetCookie().find((c) => c.startsWith('rt_session=')) ?? '';
    expect(raw).toContain('HttpOnly');
    expect(raw).toContain('SameSite=Strict');
    expect(done.headers.get('location')).toBe(`${ORIGIN}/backoffice`);

    const me = await call('/auth/me', raw.split(';')[0] ?? null);
    const body = (await me.json()) as { user: Record<string, unknown> };
    expect(body.user.role).toBe('admin');
    expect(body.user).not.toHaveProperty('discordId');
  });

  test('stores only a hash of the session token', async () => {
    ctx = start();
    const { cookie } = await login('boot');
    const token = cookie?.split('=')[1] ?? '';
    const rows = ctx.db.query<{ token_hash: string }, []>('SELECT token_hash FROM sessions').all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.token_hash).not.toBe(token);
  });

  test('logout ends the session', async () => {
    ctx = start();
    const { cookie } = await login('boot');
    expect((await call('/auth/logout', cookie, { method: 'POST' })).status).toBe(200);
    expect((await call('/auth/me', cookie)).status).toBe(401);
  });

  test('pending requests are capped', () => {
    ctx = start();
    const repo = new AuthRepository(ctx.db);
    for (let i = 0; i < MAX_PENDING + 5; i++) {
      repo.insert({
        discordId: `9${String(i).padStart(17, '0')}`,
        name: `P${i}`,
        avatarHash: null,
        role: null,
        status: 'pending',
      });
    }
    repo.prunePending(MAX_PENDING);
    expect(repo.list()).toHaveLength(MAX_PENDING);
  });

  test('development login does not exist outside development', async () => {
    ctx = start();
    expect((await ctx.app.request('/auth/dev/login?as=admin')).status).toBe(404);
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        ADMIN_TOKEN: ADMIN,
        IP_HASH_SECRET: 'b'.repeat(64),
        CORS_ORIGINS: ORIGIN,
        AUTH_DEV_LOGIN: 'true',
      }),
    ).toThrow();
  });
});

describe('/backoffice access', () => {
  test('requires a session', async () => {
    ctx = start();
    expect((await call('/backoffice/letters', null)).status).toBe(401);
  });

  test('a locutor reads letters but cannot manage access', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    await login('ana');
    await call(`/backoffice/staff/${staffId('Ana')}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'locutor', status: 'active' }),
    });
    const ana = (await login('ana')).cookie;
    expect(ana).not.toBeNull();

    await postLetter(ctx.app, { nick: 'Ouvinte', song: 'Last Christmas' });
    const res = await call('/backoffice/letters', ana);
    const body = (await res.json()) as { letters: unknown[]; counts: Record<string, number> };
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(body.letters).toHaveLength(1);
    expect(body.counts.new).toBe(1);

    expect((await call('/backoffice/staff', ana)).status).toBe(403);
  });

  test('changes without our Origin are refused (CSRF)', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    await postLetter(ctx.app, { nick: 'Ouvinte', song: 'Last Christmas' });
    const res = await call('/backoffice/letters/1', admin, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'played' }),
      headers: { origin: 'https://evil.example' },
    });
    expect(res.status).toBe(403);
    const ok = await call('/backoffice/letters/1', admin, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'played' }),
    });
    expect(ok.status).toBe(200);
  });

  test('an admin cannot change their own access', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const res = await call(`/backoffice/staff/${staffId('Dona da Rádio')}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'disabled' }),
    });
    expect(res.status).toBe(400);
  });

  test('approving needs a role', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    await login('bia');
    const res = await call(`/backoffice/staff/${staffId('Bia')}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'active' }),
    });
    expect(res.status).toBe(400);
  });

  test('disabling someone ends their sessions immediately', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    await login('ana');
    const id = staffId('Ana');
    await call(`/backoffice/staff/${id}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'admin', status: 'active' }),
    });
    const ana = (await login('ana')).cookie;
    expect((await call('/backoffice/staff', ana)).status).toBe(200);

    await call(`/backoffice/staff/${id}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'disabled' }),
    });
    expect((await call('/auth/me', ana)).status).toBe(401);
    expect((await login('ana')).location).toEndWith('?erro=sem-acesso');
  });

  test('a role change applies on the next request', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    await login('ana');
    const id = staffId('Ana');
    await call(`/backoffice/staff/${id}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'admin', status: 'active' }),
    });
    const ana = (await login('ana')).cookie;
    await call(`/backoffice/staff/${id}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'locutor' }),
    });
    expect((await call('/backoffice/staff', ana)).status).toBe(403);
  });
});
