import { describe, expect, test } from 'bun:test';
import type { Letter } from '@radio-tora/shared';
import { loadEnv } from '../src/env';
import {
  DiscordNotifier,
  escapeDiscord,
  letterPayload,
  MAX_PENDING,
} from '../src/modules/letters/discord';
import { postLetter, setup } from './helpers';

const letter: Letter = {
  id: 7,
  nick: 'Ana',
  song: 'Jingle *Bell* Rock',
  message: '@everyone olha <@123> isso',
  status: 'new',
  createdAt: '2026-12-01T18:00:00.000Z',
};

describe('Discord', () => {
  test('never pings anyone and neutralizes markdown', () => {
    const payload = letterPayload(letter);
    expect(payload.allowed_mentions).toEqual({ parse: [] });
    const text = JSON.stringify(payload.embeds);
    expect(text).not.toContain('@everyone');
    expect(text).not.toContain('<@123>');
    expect(escapeDiscord('*negrito*')).toBe('\\*negrito\\*');
  });

  test('posts the created letter to the webhook', async () => {
    const sent: unknown[] = [];
    const fakeFetch = (async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    const notifier = new DiscordNotifier('https://discord.com/api/webhooks/1/abc', fakeFetch);
    const ctx = setup({}, { notifier });
    const res = await postLetter(ctx.app, { nick: 'Ana', song: 'Last Christmas' });
    expect(res.status).toBe(201);
    await notifier.flush();
    expect(sent).toHaveLength(1);
    ctx.shutdown();
  });

  test('bot letters (honeypot) are not sent to Discord', async () => {
    let calls = 0;
    const notifier = { letterCreated: () => void calls++ };
    const ctx = setup({}, { notifier });
    await postLetter(ctx.app, { nick: 'Bot', song: 'Spam', website: 'x' });
    expect(calls).toBe(0);
    ctx.shutdown();
  });

  test('a Discord failure does not break letter submission', async () => {
    const failing = (async () => {
      throw new Error('discord fora');
    }) as unknown as typeof fetch;
    const notifier = new DiscordNotifier('https://discord.com/api/webhooks/1/abc', failing);
    const ctx = setup({}, { notifier });
    const res = await postLetter(ctx.app, { nick: 'Ana', song: 'Last Christmas' });
    expect(res.status).toBe(201);
    await notifier.flush();
    ctx.shutdown();
  });

  test('only accepts Discord webhook URLs', () => {
    const base = { ADMIN_TOKEN: 'a'.repeat(64), IP_HASH_SECRET: 'b'.repeat(64) };
    expect(() =>
      loadEnv({ ...base, DISCORD_WEBHOOK_URL: 'https://malicioso.com/api/webhooks/1/a' }),
    ).toThrow();
    expect(
      loadEnv({ ...base, DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/123/abc-DEF_1' })
        .DISCORD_WEBHOOK_URL,
    ).toBeTruthy();
  });
});

describe('Discord queue limit', () => {
  test('keeps at most MAX_PENDING sends in memory when Discord hangs', () => {
    const hanging = (() => new Promise<Response>(() => {})) as unknown as typeof fetch;
    const notifier = new DiscordNotifier('https://discord.com/api/webhooks/1/abc', hanging);
    const letter = {
      id: 1,
      nick: 'Ana',
      song: 'Last Christmas',
      message: '',
      status: 'new' as const,
      createdAt: new Date().toISOString(),
    };
    for (let i = 0; i < MAX_PENDING + 25; i++) notifier.letterCreated({ ...letter, id: i });
    expect(notifier.pendingCount).toBe(MAX_PENDING);
  });
});
