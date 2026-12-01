import type { Letter } from '@radio-tora/shared';
import { logger } from '../../lib/logger';

export type LetterNotifier = { letterCreated(letter: Letter): void };

/** Neutraliza markdown e menções: ninguém consegue dar @everyone ou formatar a mensagem. */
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
    // Nunca deixar o conteúdo marcar alguém, mesmo se o escape falhar.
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
 * Manda cada cartinha para um canal do Discord via webhook.
 * Roda só no servidor: a URL do webhook é um segredo e nunca vai para o site.
 * Envio em fila (um por vez), com tempo limite e uma nova tentativa em caso de 429.
 * Falhas não afetam quem mandou a cartinha: ela já está salva no banco.
 */
export class DiscordNotifier implements LetterNotifier {
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly webhookUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  letterCreated(letter: Letter): void {
    this.queue = this.queue.then(() => this.send(letterPayload(letter), letter.id)).catch(() => {});
  }

  /** Espera os envios pendentes (útil em testes e no desligamento). */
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
