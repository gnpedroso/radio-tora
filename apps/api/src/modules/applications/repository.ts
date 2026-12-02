import {
  type Application,
  type ApplicationStatus,
  applicationStatusSchema,
} from '@radio-tora/shared';
import type { DB } from '../../db/client';

type Row = {
  id: number;
  nick: string;
  message: string;
  status: ApplicationStatus;
  created_at: string;
};
const toApplication = (r: Row): Application => ({
  id: r.id,
  nick: r.nick,
  message: r.message,
  status: r.status,
  createdAt: r.created_at,
});
const isoAgo = (ms: number) => new Date(Date.now() - ms).toISOString();

export class ApplicationsRepository {
  constructor(private readonly db: DB) {}

  insert(data: { nick: string; message: string; ipHash: string }): Application {
    const row = this.db
      .query<Row, typeof data>(
        `INSERT INTO applications (nick, message, ip_hash) VALUES ($nick, $message, $ipHash)
         RETURNING id, nick, message, status, created_at`,
      )
      .get(data);
    if (!row) throw new Error('application_insert_failed');
    return toApplication(row);
  }

  /** Latest application from this nick (any case) or this connection, if any. */
  lastCreatedAt(nick: string, ipHash: string): Date | null {
    const row = this.db
      .query<{ last: string | null }, { nick: string; ipHash: string }>(
        `SELECT MAX(created_at) AS last FROM applications
         WHERE nick = $nick COLLATE NOCASE OR ip_hash = $ipHash`,
      )
      .get({ nick, ipHash });
    return row?.last ? new Date(row.last) : null;
  }

  list(status: ApplicationStatus | undefined, limit: number): Application[] {
    return this.db
      .query<Row, { status: string | null; limit: number }>(
        `SELECT id, nick, message, status, created_at FROM applications
         WHERE ($status IS NULL OR status = $status) ORDER BY id DESC LIMIT $limit`,
      )
      .all({ status: status ?? null, limit })
      .map(toApplication);
  }

  countsByStatus(): Record<ApplicationStatus, number> {
    const counts = Object.fromEntries(applicationStatusSchema.options.map((s) => [s, 0])) as Record<
      ApplicationStatus,
      number
    >;
    const rows = this.db
      .query<{ status: ApplicationStatus; n: number }, []>(
        'SELECT status, COUNT(*) AS n FROM applications GROUP BY status',
      )
      .all();
    for (const r of rows) counts[r.status] = r.n;
    return counts;
  }

  setStatus(id: number, status: ApplicationStatus): boolean {
    return (
      this.db.query('UPDATE applications SET status = $status WHERE id = $id').run({ id, status })
        .changes > 0
    );
  }

  remove(id: number): boolean {
    return this.db.query('DELETE FROM applications WHERE id = $id').run({ id }).changes > 0;
  }

  /** Data minimization: applications older than the retention period are deleted. */
  purgeOlderThan(ms: number): number {
    return this.db
      .query('DELETE FROM applications WHERE created_at < $before')
      .run({ before: isoAgo(ms) }).changes;
  }
}
