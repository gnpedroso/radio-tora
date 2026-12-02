import type { RadioEvent } from '@radio-tora/shared';
import type { DB } from '../../db/client';

export type EventData = {
  date: string;
  time: string | null;
  title: string;
  details: string | null;
};

const COLUMNS = 'id, date, time, title, details';

export class EventsRepository {
  constructor(private readonly db: DB) {}

  /** Events from `fromDay` (YYYY-MM-DD) on, soonest first. */
  upcoming(fromDay: string, limit = 20): RadioEvent[] {
    return this.db
      .query<RadioEvent, { fromDay: string; limit: number }>(
        `SELECT ${COLUMNS} FROM events WHERE date >= $fromDay
         ORDER BY date, COALESCE(time, '99:99'), id LIMIT $limit`,
      )
      .all({ fromDay, limit });
  }

  /** Events between `sinceDay` and the day before `beforeDay`, latest first. */
  past(sinceDay: string, beforeDay: string): RadioEvent[] {
    return this.db
      .query<RadioEvent, { sinceDay: string; beforeDay: string }>(
        `SELECT ${COLUMNS} FROM events WHERE date >= $sinceDay AND date < $beforeDay
         ORDER BY date DESC, COALESCE(time, '99:99') DESC, id DESC`,
      )
      .all({ sinceDay, beforeDay });
  }

  count(): number {
    return this.db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM events').get()?.n ?? 0;
  }

  insert(data: EventData): RadioEvent {
    const row = this.db
      .query<RadioEvent, EventData>(
        `INSERT INTO events (date, time, title, details) VALUES ($date, $time, $title, $details)
         RETURNING ${COLUMNS}`,
      )
      .get(data);
    if (!row) throw new Error('event_insert_failed');
    return row;
  }

  update(id: number, data: EventData): RadioEvent | null {
    return (
      this.db
        .query<RadioEvent, EventData & { id: number; now: string }>(
          `UPDATE events SET date = $date, time = $time, title = $title, details = $details,
             updated_at = $now
           WHERE id = $id RETURNING ${COLUMNS}`,
        )
        .get({ ...data, id, now: new Date().toISOString() }) ?? null
    );
  }

  remove(id: number): boolean {
    return this.db.query('DELETE FROM events WHERE id = $id').run({ id }).changes > 0;
  }
}
