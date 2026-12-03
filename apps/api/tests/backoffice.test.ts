import { afterEach, describe, expect, test } from 'bun:test';
import { loadEnv } from '../src/env';
import type { HabboLookup } from '../src/lib/habbo';
import type { DiscordOAuth, DiscordProfile } from '../src/modules/auth/discord-oauth';
import { AuthRepository } from '../src/modules/auth/repository';
import { MAX_OPEN_INVITES } from '../src/modules/auth/service';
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

/** Fake Habbo: "Fantasma" does not exist, "Offline" cannot be checked, "joeg" is "JoeG". */
const fakeHabbo: HabboLookup = async (nick) => {
  if (nick === 'Fantasma') return { status: 'not-found' };
  if (nick === 'Offline') return { status: 'unknown' };
  return { status: 'found', name: nick.toLowerCase() === 'joeg' ? 'JoeG' : nick };
};

const start = () =>
  setup(
    {
      BOOTSTRAP_ADMIN_DISCORD_IDS: BOOT_ID,
      BACKOFFICE_URL: `${ORIGIN}/backoffice`,
    },
    { discordOAuth: fakeDiscord, habboLookup: fakeHabbo },
  );

/** Runs the whole Discord login and returns the session cookie ("name=value") or null. */
async function login(
  who: string,
  invite?: string,
): Promise<{ cookie: string | null; location: string }> {
  const ip = freshIp();
  const q = invite ? `?convite=${invite}` : '';
  const begin = await ctx.app.request(`/auth/discord/login${q}`, {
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

/** Admin creates an invite; returns the token from the link. */
async function invite(admin: string | null, role: 'admin' | 'locutor'): Promise<string> {
  const res = await call('/backoffice/invites', admin, {
    method: 'POST',
    body: JSON.stringify({ role }),
  });
  expect(res.status).toBe(201);
  const { url } = (await res.json()) as { url: string };
  return url.split('#')[1] ?? '';
}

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

  test('without a Discord app it returns to the login screen, not raw JSON', async () => {
    ctx = setup({ BACKOFFICE_URL: `${ORIGIN}/backoffice` });
    const res = await ctx.app.request('/auth/discord/login');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(`${ORIGIN}/backoffice?erro=indisponivel`);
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

  test('people without an invite are turned away and nothing is stored', async () => {
    ctx = start();
    const r = await login('ana');
    expect(r.cookie).toBeNull();
    expect(r.location).toEndWith('?erro=sem-acesso');
    expect(new AuthRepository(ctx.db).list()).toHaveLength(0);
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

  test('a malformed invite in the login link is refused before Discord', async () => {
    ctx = start();
    const res = await ctx.app.request('/auth/discord/login?convite=<script>');
    expect(res.headers.get('location')).toEndWith('?erro=convite-invalido');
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

describe('invites', () => {
  test('an invite gives its role, once; afterwards the person just logs in', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const token = await invite(admin, 'locutor');
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const first = await login('ana', token);
    expect(first.cookie).not.toBeNull();
    const me = (await (await call('/auth/me', first.cookie)).json()) as { user: { role: string } };
    expect(me.user.role).toBe('locutor');

    // Same link again, by someone else: refused, nothing stored for them.
    expect((await login('bia', token)).location).toEndWith('?erro=convite-invalido');
    expect(staffId('Bia')).toBe(0);

    // Ana comes back later without any link.
    expect((await login('ana')).cookie).not.toBeNull();
  });

  test('the link token is stored only as a hash and never listed', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const token = await invite(admin, 'admin');
    const rows = ctx.db.query<{ token_hash: string }, []>('SELECT token_hash FROM invites').all();
    expect(rows[0]?.token_hash).not.toBe(token);
    const list = await (await call('/backoffice/invites', admin)).text();
    expect(list).not.toContain(token);
    expect(list).toContain('"role":"admin"');
  });

  test('expired and cancelled invites do not work', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const expired = await invite(admin, 'locutor');
    ctx.db.query("UPDATE invites SET expires_at = '2000-01-01T00:00:00.000Z'").run();
    expect((await login('ana', expired)).location).toEndWith('?erro=convite-invalido');

    const cancelled = await invite(admin, 'locutor');
    const open = (await (await call('/backoffice/invites', admin)).json()) as {
      invites: { id: number }[];
    };
    const id = open.invites[0]?.id;
    expect((await call(`/backoffice/invites/${id}`, admin, { method: 'DELETE' })).status).toBe(200);
    expect((await login('ana', cancelled)).location).toEndWith('?erro=convite-invalido');
  });

  test('team members logging in with a stray link do not use it up', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const token = await invite(admin, 'admin');
    expect((await login('boot', token)).cookie).not.toBeNull();
    expect((await login('ana', token)).cookie).not.toBeNull();
  });

  test('open invites are capped', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    for (let i = 0; i < MAX_OPEN_INVITES; i++) await invite(admin, 'locutor');
    const res = await call('/backoffice/invites', admin, {
      method: 'POST',
      body: JSON.stringify({ role: 'locutor' }),
    });
    expect(res.status).toBe(400);
  });

  test('a new invite gives access back to someone who was removed', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    await login('ana', await invite(admin, 'locutor'));
    await call(`/backoffice/staff/${staffId('Ana')}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'disabled' }),
    });
    expect((await login('ana')).location).toEndWith('?erro=sem-acesso');
    expect((await login('ana', await invite(admin, 'admin'))).cookie).not.toBeNull();
  });
});

describe('/backoffice access', () => {
  test('requires a session', async () => {
    ctx = start();
    expect((await call('/backoffice/letters', null)).status).toBe(401);
  });

  test('a locutor reads letters but cannot manage access or invites', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const ana = (await login('ana', await invite(admin, 'locutor'))).cookie;

    await postLetter(ctx.app, { nick: 'Ouvinte', song: 'Last Christmas' });
    const res = await call('/backoffice/letters', ana);
    const body = (await res.json()) as { letters: unknown[]; counts: Record<string, number> };
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(body.letters).toHaveLength(1);
    expect(body.counts.new).toBe(1);

    expect((await call('/backoffice/staff', ana)).status).toBe(403);
    expect((await call('/backoffice/invites', ana)).status).toBe(403);
    const create = await call('/backoffice/invites', ana, {
      method: 'POST',
      body: JSON.stringify({ role: 'admin' }),
    });
    expect(create.status).toBe(403);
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
    const forgedInvite = await call('/backoffice/invites', admin, {
      method: 'POST',
      body: JSON.stringify({ role: 'admin' }),
      headers: { origin: 'https://evil.example' },
    });
    expect(forgedInvite.status).toBe(403);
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

  test('removing someone ends their sessions immediately', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const ana = (await login('ana', await invite(admin, 'admin'))).cookie;
    expect((await call('/backoffice/staff', ana)).status).toBe(200);

    await call(`/backoffice/staff/${staffId('Ana')}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'disabled' }),
    });
    expect((await call('/auth/me', ana)).status).toBe(401);
  });

  test('a role change applies on the next request', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const ana = (await login('ana', await invite(admin, 'admin'))).cookie;
    await call(`/backoffice/staff/${staffId('Ana')}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'locutor' }),
    });
    expect((await call('/backoffice/staff', ana)).status).toBe(403);
  });
});

describe('Habbo nick', () => {
  const setNick = (cookie: string | null, habboNick: string) =>
    call('/auth/me/habbo', cookie, { method: 'PUT', body: JSON.stringify({ habboNick }) });

  test("starts empty and keeps Habbo's official spelling", async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const me = (await (await call('/auth/me', admin)).json()) as { user: { habboNick: unknown } };
    expect(me.user.habboNick).toBeNull();
    const res = await setNick(admin, 'joeg');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { habboNick: string } };
    expect(body.user.habboNick).toBe('JoeG');
  });

  test('requires a session and our Origin', async () => {
    ctx = start();
    expect((await setNick(null, 'JoeG')).status).toBe(401);
    const admin = (await login('boot')).cookie;
    const forged = await call('/auth/me/habbo', admin, {
      method: 'PUT',
      body: JSON.stringify({ habboNick: 'JoeG' }),
      headers: { origin: 'https://evil.example' },
    });
    expect(forged.status).toBe(403);
  });

  test('refuses invalid and non-existent nicks', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    expect((await setNick(admin, '<script>')).status).toBe(400);
    expect((await setNick(admin, 'Fantasma')).status).toBe(400);
  });

  test('accepts the nick as typed when Habbo cannot be reached', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const res = await setNick(admin, 'Offline');
    expect(res.status).toBe(200);
  });

  test('one nick per team member (any case)', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const ana = (await login('ana', await invite(admin, 'locutor'))).cookie;
    expect((await setNick(admin, 'JoeG')).status).toBe(200);
    expect((await setNick(ana, 'joeg')).status).toBe(409);
    // Saving your own nick again is fine.
    expect((await setNick(admin, 'JoeG')).status).toBe(200);
  });
});

describe('team management (admin)', () => {
  const add = (cookie: string | null, nick: string, role: string) =>
    call('/backoffice/team', cookie, { method: 'POST', body: JSON.stringify({ nick, role }) });

  test('add, edit, reorder and remove; the website sees the changes', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const a = (await (await add(admin, 'joeg', 'Admin do Grupo')).json()) as {
      member: { id: number; nick: string };
    };
    expect(a.member.nick).toBe('JoeG'); // official Habbo spelling
    const b = (await (await add(admin, 'Apogeu99', 'Chefe')).json()) as {
      member: { id: number };
    };

    const edit = await call(`/backoffice/team/${b.member.id}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({
        nick: 'Apogeu99',
        role: 'Chefe da Carpintaria',
        show: '  Torando\u200b a Tarde ',
      }),
    });
    expect(edit.status).toBe(200);

    const order = await call('/backoffice/team/order', admin, {
      method: 'PUT',
      body: JSON.stringify({ ids: [b.member.id, a.member.id] }),
    });
    expect(order.status).toBe(200);

    const site = (await (await ctx.app.request('/team')).json()) as {
      members: { nick: string; role: string; show: string | null }[];
    };
    expect(site.members.map((m) => m.nick)).toEqual(['Apogeu99', 'JoeG']);
    expect(site.members[0]?.role).toBe('Chefe da Carpintaria');
    expect(site.members[0]?.show).toBe('Torando a Tarde'); // cleaned
    expect(site.members[1]?.show).toBeNull();

    const cleared = await call(`/backoffice/team/${b.member.id}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ nick: 'Apogeu99', role: 'Chefe da Carpintaria', show: '  ' }),
    });
    expect(((await cleared.json()) as { member: { show: string | null } }).member.show).toBeNull();

    const del = await call(`/backoffice/team/${a.member.id}`, admin, { method: 'DELETE' });
    expect(del.status).toBe(200);
    const after = (await (await ctx.app.request('/team')).json()) as { members: unknown[] };
    expect(after.members).toHaveLength(1);
  });

  test('refuses unknown Habbo nicks, duplicates and empty roles', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    expect((await add(admin, 'Fantasma', 'Locutor')).status).toBe(400);
    expect((await add(admin, 'JoeG', 'Locutor')).status).toBe(201);
    expect((await add(admin, 'joeg', 'Outro')).status).toBe(409);
    expect((await add(admin, 'Outro', '   ')).status).toBe(400);
    expect((await add(admin, '<b>x</b>', 'Locutor')).status).toBe(400);
  });

  test('a reorder must list every member exactly once', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const a = (await (await add(admin, 'JoeG', 'Locutor')).json()) as { member: { id: number } };
    await add(admin, 'Apogeu99', 'Chefe');
    const res = await call('/backoffice/team/order', admin, {
      method: 'PUT',
      body: JSON.stringify({ ids: [a.member.id, a.member.id] }),
    });
    expect(res.status).toBe(409);
  });

  test('locutores cannot manage the team or events', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const ana = (await login('ana', await invite(admin, 'locutor'))).cookie;
    expect((await add(ana, 'JoeG', 'Locutor')).status).toBe(403);
    const ev = await call('/backoffice/events', ana, {
      method: 'POST',
      body: JSON.stringify({ date: '2030-01-01', title: 'Festa' }),
    });
    expect(ev.status).toBe(403);
    expect((await call('/backoffice/events', ana)).status).toBe(403);
  });
});

describe('events', () => {
  const create = (cookie: string | null, body: Record<string, unknown>) =>
    call('/backoffice/events', cookie, { method: 'POST', body: JSON.stringify(body) });

  test('the migration keeps the existing 11/12 event', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const list = (await (await call('/backoffice/events', admin)).json()) as {
      upcoming: { title: string }[];
      past: { title: string }[];
    };
    const all = [...list.upcoming, ...list.past].map((e) => e.title);
    expect(all).toContain('Premiação dos rankings');
  });

  test('add, edit and delete; the website lists only upcoming events, soonest first', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    ctx.db.query('DELETE FROM events').run();
    const later = (await (
      await create(admin, { date: '2099-12-31', title: 'Réveillon', details: null })
    ).json()) as { event: { id: number; time: string | null; details: string | null } };
    expect(later.event.time).toBeNull();
    expect(later.event.details).toBeNull();
    await create(admin, { date: '2099-06-01', time: '20:00', title: 'Festa junina' });
    await create(admin, { date: '2000-01-01', title: 'Antigo' });

    const site = (await (await ctx.app.request('/events')).json()) as {
      events: { title: string }[];
    };
    expect(site.events.map((e) => e.title)).toEqual(['Festa junina', 'Réveillon']);

    const edit = await call(`/backoffice/events/${later.event.id}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ date: '2099-12-31', time: '23:00', title: 'Virada na carpintaria' }),
    });
    expect(((await edit.json()) as { event: { time: string } }).event.time).toBe('23:00');

    expect(
      (await call(`/backoffice/events/${later.event.id}`, admin, { method: 'DELETE' })).status,
    ).toBe(200);
    expect(
      (await call(`/backoffice/events/${later.event.id}`, admin, { method: 'DELETE' })).status,
    ).toBe(404);
  });

  test('validates dates, times and titles', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    expect((await create(admin, { date: '2030-02-30', title: 'Festa' })).status).toBe(400);
    expect(
      (await create(admin, { date: '2030-02-10', time: '25:00', title: 'Festa' })).status,
    ).toBe(400);
    expect((await create(admin, { date: '2030-02-10', title: ' ' })).status).toBe(400);
    expect((await create(admin, { date: '2030-02-10', title: 'x'.repeat(61) })).status).toBe(400);
  });
});

describe('housekeeping', () => {
  test('old used or expired invites are purged; open ones stay', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    await invite(admin, 'locutor');
    await invite(admin, 'locutor');
    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
    ctx.db.query('UPDATE invites SET used_at = $old, expires_at = $old WHERE id = 1').run({ old });
    expect(new AuthRepository(ctx.db).purgeOldInvites()).toBe(1);
    const left = ctx.db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM invites').get();
    expect(left?.n).toBe(1);
  });
});

describe('top supporters', () => {
  const add = (cookie: string | null, nick: string, coins: number) =>
    call('/backoffice/supporters', cookie, {
      method: 'POST',
      body: JSON.stringify({ nick, coins }),
    });

  test('the website shows only position and nick, highest support first', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    expect((await add(admin, 'joeg', 150)).status).toBe(201);
    expect((await add(admin, 'Apogeu99', 900)).status).toBe(201);
    expect((await add(admin, 'Zero', 0)).status).toBe(201);
    const res = await ctx.app.request('/supporters');
    const text = await res.text();
    const body = JSON.parse(text) as { supporters: { rank: number; nick: string }[] };
    expect(body.supporters).toEqual([
      { rank: 1, nick: 'Apogeu99' },
      { rank: 2, nick: 'JoeG' },
    ]);
    expect(text).not.toContain('900');
    expect(text).not.toContain('coins');
  });

  test('admins edit and remove; duplicates and bad values are refused', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const created = (await (await add(admin, 'JoeG', 10)).json()) as { supporter: { id: number } };
    expect((await add(admin, 'joeg', 5)).status).toBe(409);
    expect((await add(admin, 'Fantasma', 5)).status).toBe(400);
    expect((await add(admin, 'Ana', -1)).status).toBe(400);
    expect((await add(admin, 'Ana', 1.5)).status).toBe(400);
    const edit = await call(`/backoffice/supporters/${created.supporter.id}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ nick: 'JoeG', coins: 500 }),
    });
    expect(((await edit.json()) as { supporter: { coins: number } }).supporter.coins).toBe(500);
    const del = await call(`/backoffice/supporters/${created.supporter.id}`, admin, {
      method: 'DELETE',
    });
    expect(del.status).toBe(200);
  });

  test('locutores cannot see or change supporters', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const ana = (await login('ana', await invite(admin, 'locutor'))).cookie;
    expect((await call('/backoffice/supporters', ana)).status).toBe(403);
    expect((await add(ana, 'JoeG', 10)).status).toBe(403);
  });
});

describe('job applications (Venha trabalhar conosco)', () => {
  const apply = (body: Record<string, unknown>, ip = freshIp()) =>
    ctx.app.request('/applications', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: JSON.stringify(body),
    });
  const text = 'Sou locutor há dois anos e adoro a carpintaria do Habbo.';

  test('anyone applies; admins read, mark and delete', async () => {
    ctx = start();
    expect((await apply({ nick: 'Novato', message: text })).status).toBe(201);
    const admin = (await login('boot')).cookie;
    const list = (await (await call('/backoffice/applications?status=new', admin)).json()) as {
      applications: { id: number; nick: string; message: string }[];
      counts: { new: number };
    };
    expect(list.counts.new).toBe(1);
    expect(list.applications[0]?.message).toBe(text);
    const id = list.applications[0]?.id;
    const mark = await call(`/backoffice/applications/${id}`, admin, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'read' }),
    });
    expect(mark.status).toBe(200);
    expect((await call(`/backoffice/applications/${id}`, admin, { method: 'DELETE' })).status).toBe(
      200,
    );
  });

  test('one application per nick and per connection a day', async () => {
    ctx = start();
    const ip = freshIp();
    expect((await apply({ nick: 'Novato', message: text }, ip)).status).toBe(201);
    const again = await apply({ nick: 'novato', message: text });
    expect(again.status).toBe(429);
    expect((await apply({ nick: 'Outro', message: text }, ip)).status).toBe(429);
  });

  test('refuses links, short texts, bad nicks; honeypot stores nothing', async () => {
    ctx = start();
    expect((await apply({ nick: 'Novato', message: `${text} www.golpe.com` })).status).toBe(400);
    expect((await apply({ nick: 'Novato', message: 'oi' })).status).toBe(400);
    expect((await apply({ nick: '<b>', message: text })).status).toBe(400);
    expect((await apply({ nick: 'Robo', message: text, website: 'x' })).status).toBe(201);
    const n = ctx.db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM applications').get();
    expect(n?.n).toBe(0);
  });

  test('only admins read applications', async () => {
    ctx = start();
    const admin = (await login('boot')).cookie;
    const ana = (await login('ana', await invite(admin, 'locutor'))).cookie;
    expect((await call('/backoffice/applications', ana)).status).toBe(403);
    expect((await call('/backoffice/applications', null)).status).toBe(401);
  });
});
