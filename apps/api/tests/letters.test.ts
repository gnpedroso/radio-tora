import { afterEach, describe, expect, test } from 'bun:test';
import { LETTER_COOLDOWN_SECONDS } from '@radio-tora/shared';
import { ADMIN, freshIp, postLetter, setup } from './helpers';

let ctx: ReturnType<typeof setup>;
afterEach(() => ctx?.shutdown());

const valid = { nick: 'Lenhador-01', song: 'Jingle Bell Rock', message: 'Feliz Natal!' };

describe('POST /letters', () => {
  test('accepts a valid letter', async () => {
    ctx = setup();
    const res = await postLetter(ctx.app, valid);
    expect(res.status).toBe(201);
    expect(ctx.letters.list({ limit: 10 })).toHaveLength(1);
  });

  test('rejects nicks with forbidden characters', async () => {
    ctx = setup();
    const res = await postLetter(ctx.app, { ...valid, nick: '<script>' });
    expect(res.status).toBe(400);
  });

  test('rejects links in the message', async () => {
    ctx = setup();
    const res = await postLetter(ctx.app, { ...valid, message: 'entra em www.golpe.com' });
    expect(res.status).toBe(400);
  });

  test('strips control characters and extra spaces', async () => {
    ctx = setup();
    await postLetter(ctx.app, { ...valid, song: '  Jingle\u0000   Bell ‮ Rock ' });
    expect(ctx.letters.list({ limit: 1 })[0]?.song).toBe('Jingle Bell Rock');
  });

  test('filled honeypot pretends success and stores nothing', async () => {
    ctx = setup();
    const res = await postLetter(ctx.app, { ...valid, website: 'http://spam' });
    expect(res.status).toBe(201);
    expect(ctx.letters.list({ limit: 10 })).toHaveLength(0);
  });

  test('blocks duplicate requests', async () => {
    ctx = setup();
    expect((await postLetter(ctx.app, valid)).status).toBe(201);
    expect((await postLetter(ctx.app, valid)).status).toBe(409);
  });

  test('flood guard: at most 3 requests per IP every 10 minutes', async () => {
    ctx = setup();
    const ip = freshIp();
    // Honeypot requests store nothing (no cooldown), so only the IP limiter applies.
    const bot = { ...valid, website: 'spam' };
    for (let i = 0; i < 3; i++) expect((await postLetter(ctx.app, bot, ip)).status).toBe(201);
    const blocked = await postLetter(ctx.app, bot, ip);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBeTruthy();
  });

  test('rejects oversized bodies', async () => {
    ctx = setup();
    const res = await postLetter(ctx.app, { ...valid, message: 'x'.repeat(10_000) });
    expect(res.status).toBe(413);
  });

  test('rejects non-JSON bodies', async () => {
    ctx = setup();
    const res = await ctx.app.request('/letters', {
      method: 'POST',
      headers: { 'content-type': 'text/plain', 'x-forwarded-for': freshIp() },
      body: 'oi',
    });
    expect(res.status).toBe(400);
  });

  test('errors never leak stack traces', async () => {
    ctx = setup();
    const res = await postLetter(ctx.app, { nick: 123 });
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['error']);
  });
});

describe('letter cooldown', () => {
  test('same nick must wait, even from another connection', async () => {
    ctx = setup();
    expect((await postLetter(ctx.app, valid)).status).toBe(201);
    const again = await postLetter(ctx.app, { ...valid, nick: 'LENHADOR-01', song: 'Outra' });
    expect(again.status).toBe(429);
    const retry = Number(again.headers.get('retry-after'));
    expect(retry).toBeGreaterThan(0);
    expect(retry).toBeLessThanOrEqual(LETTER_COOLDOWN_SECONDS);
    const body = (await again.json()) as { error: string; retryAfter: number };
    expect(body.retryAfter).toBe(retry);
    expect(body.error).toContain('Calma, lenhador');
  });

  test('same connection must wait, even with another nick', async () => {
    ctx = setup();
    const ip = freshIp();
    expect((await postLetter(ctx.app, valid, ip)).status).toBe(201);
    const other = await postLetter(ctx.app, { nick: 'Outro', song: 'Outra' }, ip);
    expect(other.status).toBe(429);
  });

  test('allows a new letter after the cooldown', async () => {
    ctx = setup();
    expect((await postLetter(ctx.app, valid)).status).toBe(201);
    const past = new Date(Date.now() - (LETTER_COOLDOWN_SECONDS + 1) * 1000).toISOString();
    ctx.db.query('UPDATE letters SET created_at = $past').run({ past });
    const next = await postLetter(ctx.app, { ...valid, song: 'Outra música' });
    expect(next.status).toBe(201);
  });

  test('other people are not affected', async () => {
    ctx = setup();
    expect((await postLetter(ctx.app, valid)).status).toBe(201);
    expect((await postLetter(ctx.app, { nick: 'Vizinho', song: 'Outra' })).status).toBe(201);
  });
});

describe('/admin', () => {
  test('requires the token', async () => {
    ctx = setup();
    expect((await ctx.app.request('/admin/letters')).status).toBe(401);
    const wrong = await ctx.app.request('/admin/letters', {
      headers: { authorization: 'Bearer errado' },
    });
    expect(wrong.status).toBe(401);
  });

  test('lists and moderates letters with the right token', async () => {
    ctx = setup();
    await postLetter(ctx.app, valid);
    const auth = { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' };
    const list = await ctx.app.request('/admin/letters', { headers: auth });
    expect(list.status).toBe(200);
    expect(list.headers.get('cache-control')).toBe('no-store');
    const { letters } = (await list.json()) as { letters: { id: number }[] };
    const id = letters[0]?.id;
    const patch = await ctx.app.request(`/admin/letters/${id}`, {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({ status: 'played' }),
    });
    expect(patch.status).toBe(200);
    expect(ctx.letters.list({ limit: 1 })[0]?.status).toBe('played');
  });

  test('replaces the team with validation', async () => {
    ctx = setup();
    const auth = { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' };
    const bad = await ctx.app.request('/admin/team', {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({ members: [{ nick: '', role: '' }] }),
    });
    expect(bad.status).toBe(400);
    const ok = await ctx.app.request('/admin/team', {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({ members: [{ nick: 'Ana', role: 'Locutora' }] }),
    });
    expect(ok.status).toBe(200);
  });

  test('the old schedule route no longer exists', async () => {
    ctx = setup();
    const res = await ctx.app.request('/admin/schedule', {
      method: 'PUT',
      headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' },
      body: '{}',
    });
    expect(res.status).toBe(404);
  });
});
