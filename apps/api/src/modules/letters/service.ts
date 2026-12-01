import { type Letter, letterInputSchema } from '@radio-tora/shared';
import { HttpError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import type { LetterNotifier } from './discord';
import type { LettersRepository } from './repository';

const HOUR = 60 * 60 * 1000;

export const LETTER_RULES = {
  maxPerNickPerHour: 5,
  duplicateWindowMs: 6 * HOUR,
} as const;

/** Palavras bloqueadas (minúsculas, sem acento). Edite à vontade. */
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
      // Honeypot preenchido: finge sucesso para não ensinar o bot.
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

    if (this.repo.countByNickSince(input.nick, HOUR) >= LETTER_RULES.maxPerNickPerHour) {
      throw new HttpError(429, 'Esse nick já mandou muitas cartinhas nesta hora. Espera um pouco!');
    }
    if (this.repo.existsDuplicate(input.nick, input.song, LETTER_RULES.duplicateWindowMs)) {
      throw new HttpError(409, 'Você já pediu essa música hoje. O locutor já recebeu!');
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
