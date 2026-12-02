import type { Supporter } from '@radio-tora/shared';
import type { DB } from '../../db/client';

export type SupporterData = { nick: string; coins: number };

export class SupportersRepository {
  constructor(private readonly db: DB) {}

  /** Highest support first; ties keep the oldest supporter ahead. */
  all(): Supporter[] {
    return this.db
      .query<Supporter, []>('SELECT id, nick, coins FROM supporters ORDER BY coins DESC, id')
      .all();
  }

  top(limit: number): { nick: string }[] {
    return this.db
      .query<{ nick: string }, { limit: number }>(
        'SELECT nick FROM supporters WHERE coins > 0 ORDER BY coins DESC, id LIMIT $limit',
      )
      .all({ limit });
  }

  findByNick(nick: string): Supporter | null {
    return (
      this.db
        .query<Supporter, { nick: string }>(
          'SELECT id, nick, coins FROM supporters WHERE nick = $nick COLLATE NOCASE',
        )
        .get({ nick }) ?? null
    );
  }

  count(): number {
    return this.db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM supporters').get()?.n ?? 0;
  }

  insert(data: SupporterData): Supporter {
    const row = this.db
      .query<Supporter, SupporterData>(
        'INSERT INTO supporters (nick, coins) VALUES ($nick, $coins) RETURNING id, nick, coins',
      )
      .get(data);
    if (!row) throw new Error('supporter_insert_failed');
    return row;
  }

  update(id: number, data: SupporterData): Supporter | null {
    return (
      this.db
        .query<Supporter, SupporterData & { id: number; now: string }>(
          `UPDATE supporters SET nick = $nick, coins = $coins, updated_at = $now
           WHERE id = $id RETURNING id, nick, coins`,
        )
        .get({ ...data, id, now: new Date().toISOString() }) ?? null
    );
  }

  remove(id: number): boolean {
    return this.db.query('DELETE FROM supporters WHERE id = $id').run({ id }).changes > 0;
  }
}
