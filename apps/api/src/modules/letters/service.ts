import { LETTER_COOLDOWN_SECONDS, type Letter, letterInputSchema } from '@radio-tora/shared';
import { HttpError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import type { LetterNotifier } from './discord';
import type { LettersRepository } from './repository';

const HOUR = 60 * 60 * 1000;

export const LETTER_RULES = {
  /** One letter per nick AND per connection (IP HMAC) within this window. */
  cooldownMs: LETTER_COOLDOWN_SECONDS * 1000,
  duplicateWindowMs: 6 * HOUR,
} as const;

/** "5 minutos", "1 minuto", "menos de um minuto". */
function waitText(seconds: number): string {
  if (seconds < 60) return 'menos de um minuto';
  const min = Math.ceil(seconds / 60);
  return min === 1 ? '1 minuto' : `${min} minutos`;
}

/** Blocked words (lowercase, no accents). Edit freely. */
const BLOCKLIST: string[] = [];

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');

export class LettersService {
  constructor(
    private readonly repo: LettersRepository,
    private readonly notifier?: LetterNotifier,
  ) {}

  create(raw: unknown, ipHash: string): Letter {
    const input = letterInputSchema.parse(raw);

    if (input.website) {
      // Honeypot filled: pretend success so the bot learns nothing.
      logger.warn('letter_honeypot', { ipHash });
      return {
        id: 0,
        nick: input.nick,
        song: input.song,
        message: '',
        status: 'new',
        createdAt: new Date().toISOString(),
      };
    }

    const text = normalize(`${input.song} ${input.message}`);
    if (BLOCKLIST.some((w) => text.includes(w))) {
      throw new HttpError(400, 'Sua cartinha tem palavras não permitidas.');
    }

    if (this.repo.existsDuplicate(input.nick, input.song, LETTER_RULES.duplicateWindowMs)) {
      throw new HttpError(409, 'Você já pediu essa música hoje. O locutor já recebeu!');
    }

    const last = this.repo.lastCreatedAt(input.nick, ipHash);
    if (last) {
      const waitMs = last.getTime() + LETTER_RULES.cooldownMs - Date.now();
      if (waitMs > 0) {
        const seconds = Math.ceil(waitMs / 1000);
        throw new HttpError(
          429,
          `Calma, lenhador! Você pode mandar outra cartinha em ${waitText(seconds)}.`,
          seconds,
        );
      }
    }

    const letter = this.repo.insert({
      nick: input.nick,
      song: input.song,
      message: input.message,
      ipHash,
    });
    logger.info('letter_created', { id: letter.id });
    this.notifier?.letterCreated(letter);
    return letter;
  }
}
