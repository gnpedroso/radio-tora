import type { Letter } from '@radio-tora/shared';
import { logger } from '../../lib/logger';

export type LetterNotifier = { letterCreated(letter: Letter): void };

/** Neutralizes markdown and mentions: nobody can @everyone or format the message. */
export function escapeDiscord(text: string): string {
  return text
    .replace(/([\\*_`~|>#[\]()-])/g, '\\$1')
    .replace(/@/g, '@​')
    .replace(/<(?=[@#:a])/g, '<​');
}

export function letterPayload(letter: Letter) {
  const fields = [
    { name: 'Nick', value: escapeDiscord(letter.nick), inline: true },
    { name: 'Música', value: escapeDiscord(letter.song), inline: true },
  ];
  if (letter.message)
    fields.push({ name: 'Recado', value: escapeDiscord(letter.message), inline: false });
  return {
    username: 'Rádio Tora',
    // Never let the content ping anyone, even if escaping fails.
    allowed_mentions: { parse: [] as string[] },
    embeds: [
      {
        title: '💌 Nova cartinha',
        color: 0xc7372f,
        fields,
        footer: { text: `#${letter.id}` },
        timestamp: letter.createdAt,
      },
    ],
  };
}

/**
 * Posts each letter to a Discord channel through a webhook.
 * Server-side only: the webhook URL is a secret and never reaches the website.
 * Sends are queued (one at a time), with a timeout and one retry on 429. If Discord is down,
 * at most MAX_PENDING sends wait in memory; extra ones are skipped (letters stay in the database).
 * Failures never affect the sender: the letter is already saved in the database.
 */
export const MAX_PENDING = 100;

export class DiscordNotifier implements LetterNotifier {
  private queue: Promise<void> = Promise.resolve();
  private pending = 0;

  constructor(
    private readonly webhookUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  letterCreated(letter: Letter): void {
    if (this.pending >= MAX_PENDING) {
      logger.warn('discord_queue_full', { letterId: letter.id });
      return;
    }
    this.pending += 1;
    this.queue = this.queue
      .then(() => this.send(letterPayload(letter), letter.id))
      .catch(() => {})
      .finally(() => {
        this.pending -= 1;
      });
  }

  /** Sends waiting or in progress. */
  get pendingCount(): number {
    return this.pending;
  }

  /** Waits for pending sends (useful in tests and on shutdown). */
  flush(): Promise<void> {
    return this.queue;
  }

  private async send(body: unknown, letterId: number, attempt = 0): Promise<void> {
    try {
      const res = await this.fetchImpl(this.webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      });
      if (res.status === 429 && attempt === 0) {
        const data = (await res.json().catch(() => ({}))) as { retry_after?: number };
        const waitMs = Math.min(5000, Math.max(500, (data.retry_after ?? 1) * 1000));
        await new Promise((r) => setTimeout(r, waitMs));
        return this.send(body, letterId, attempt + 1);
      }
      if (!res.ok) logger.warn('discord_failed', { letterId, status: res.status });
    } catch (err) {
      logger.warn('discord_failed', { letterId, error: String(err) });
    }
  }
}
