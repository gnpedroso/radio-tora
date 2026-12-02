import { type Letter, type LetterStatus, letterStatusSchema } from '@radio-tora/shared';
import type { DB } from '../../db/client';

type Row = {
  id: number;
  nick: string;
  song: string;
  message: string;
  status: LetterStatus;
  created_at: string;
};

const toLetter = (r: Row): Letter => ({
  id: r.id,
  nick: r.nick,
  song: r.song,
  message: r.message,
  status: r.status,
  createdAt: r.created_at,
});

const isoAgo = (ms: number, now = Date.now()) => new Date(now - ms).toISOString();

export class LettersRepository {
  constructor(private readonly db: DB) {}

  insert(data: { nick: string; song: string; message: string; ipHash: string }): Letter {
    const row = this.db
      .query<Row, typeof data>(
        `INSERT INTO letters (nick, song, message, ip_hash)
         VALUES ($nick, $song, $message, $ipHash)
         RETURNING id, nick, song, message, status, created_at`,
      )
      .get(data);
    if (!row) throw new Error('insert_failed');
    return toLetter(row);
  }

  /** Time of the latest letter from this nick (any case) or this connection, if any. */
  lastCreatedAt(nick: string, ipHash: string): Date | null {
    const row = this.db
      .query<{ last: string | null }, { nick: string; ipHash: string }>(
        `SELECT MAX(created_at) AS last FROM letters
         WHERE nick = $nick COLLATE NOCASE OR ip_hash = $ipHash`,
      )
      .get({ nick, ipHash });
    return row?.last ? new Date(row.last) : null;
  }

  existsDuplicate(nick: string, song: string, sinceMs: number): boolean {
    return !!this.db
      .query<{ id: number }, { nick: string; song: string; since: string }>(
        `SELECT id FROM letters
         WHERE nick = $nick COLLATE NOCASE AND song = $song COLLATE NOCASE AND created_at >= $since
         LIMIT 1`,
      )
      .get({ nick, song, since: isoAgo(sinceMs) });
  }

  list(opts: { status?: LetterStatus; limit: number; beforeId?: number }): Letter[] {
    return this.db
      .query<Row, { status: string | null; limit: number; beforeId: number | null }>(
        `SELECT id, nick, song, message, status, created_at FROM letters
         WHERE ($status IS NULL OR status = $status)
           AND ($beforeId IS NULL OR id < $beforeId)
         ORDER BY id DESC LIMIT $limit`,
      )
      .all({ status: opts.status ?? null, limit: opts.limit, beforeId: opts.beforeId ?? null })
      .map(toLetter);
  }

  setStatus(id: number, status: LetterStatus): boolean {
    const res = this.db
      .query('UPDATE letters SET status = $status WHERE id = $id')
      .run({ id, status });
    return res.changes > 0;
  }

  /** Number of letters per status (every status present, 0 when empty). */
  countsByStatus(): Record<LetterStatus, number> {
    const counts = Object.fromEntries(letterStatusSchema.options.map((s) => [s, 0])) as Record<
      LetterStatus,
      number
    >;
    const rows = this.db
      .query<{ status: LetterStatus; n: number }, []>(
        'SELECT status, COUNT(*) AS n FROM letters GROUP BY status',
      )
      .all();
    for (const r of rows) counts[r.status] = r.n;
    return counts;
  }

  /** Deletes old letters (data minimization). */
  purgeOlderThan(ms: number): number {
    return this.db
      .query('DELETE FROM letters WHERE created_at < $before')
      .run({ before: isoAgo(ms) }).changes;
  }
}
