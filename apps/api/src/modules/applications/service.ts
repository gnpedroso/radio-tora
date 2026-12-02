import {
  APPLICATION_COOLDOWN_HOURS,
  type ApplicationInput,
  applicationInputSchema,
} from '@radio-tora/shared';
import { HttpError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import type { ApplicationsRepository } from './repository';

const HOUR = 60 * 60 * 1000;

/**
 * "Venha trabalhar conosco": anyone can apply; admins read it in the backoffice.
 * Anti-abuse: honeypot, no links, size limits (schema), and one application per nick and per
 * connection (IP HMAC) every APPLICATION_COOLDOWN_HOURS.
 */
export class ApplicationsService {
  constructor(private readonly repo: ApplicationsRepository) {}

  create(raw: ApplicationInput, ipHash: string): void {
    const input = applicationInputSchema.parse(raw);
    if (input.website) {
      logger.warn('application_honeypot', { ipHash });
      return; // pretend success: the bot learns nothing
    }
    const last = this.repo.lastCreatedAt(input.nick, ipHash);
    if (last) {
      const waitMs = last.getTime() + APPLICATION_COOLDOWN_HOURS * HOUR - Date.now();
      if (waitMs > 0) {
        throw new HttpError(
          429,
          'Já recebemos a sua candidatura! A equipe vai ler com carinho. Dá pra mandar outra amanhã.',
          Math.ceil(waitMs / 1000),
        );
      }
    }
    const app = this.repo.insert({ nick: input.nick, message: input.message, ipHash });
    logger.info('application_created', { id: app.id });
  }
}
