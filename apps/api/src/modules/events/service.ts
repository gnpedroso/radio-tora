import { type RadioEvent, type RadioEventInput, radioEventInputSchema } from '@radio-tora/shared';
import { HttpError } from '../../lib/errors';
import { zonedParts } from '../../lib/time';
import type { EventsRepository } from './repository';

const MAX_EVENTS = 200;
const DAY = 24 * 60 * 60 * 1000;

/** Upcoming events, managed by admins in the backoffice. */
export class EventsService {
  constructor(
    private readonly repo: EventsRepository,
    private readonly timeZone: string,
  ) {}

  /** For the backoffice: everything upcoming, plus the last 30 days. */
  adminList(): { upcoming: RadioEvent[]; past: RadioEvent[] } {
    const today = zonedParts(this.timeZone).day;
    const since = zonedParts(this.timeZone, new Date(Date.now() - 30 * DAY)).day;
    return { upcoming: this.repo.upcoming(today, MAX_EVENTS), past: this.repo.past(since, today) };
  }

  add(raw: RadioEventInput): RadioEvent {
    if (this.repo.count() >= MAX_EVENTS) {
      throw new HttpError(400, 'Eventos demais guardados. Apague alguns antigos.');
    }
    return this.repo.insert(radioEventInputSchema.parse(raw));
  }

  update(id: number, raw: RadioEventInput): RadioEvent {
    const updated = this.repo.update(id, radioEventInputSchema.parse(raw));
    if (!updated) throw new HttpError(404, 'Evento não encontrado');
    return updated;
  }

  remove(id: number): void {
    if (!this.repo.remove(id)) throw new HttpError(404, 'Evento não encontrado');
  }
}
