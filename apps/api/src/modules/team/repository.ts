import type { TeamMember } from '@radio-tora/shared';
import type { DB } from '../../db/client';

export type NewMember = Omit<TeamMember, 'id'>;

export class TeamRepository {
  constructor(private readonly db: DB) {}

  count(): number {
    return this.db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM team_members').get()?.n ?? 0;
  }

  all(): TeamMember[] {
    return this.db
      .query<TeamMember, []>('SELECT id, nick, role, show FROM team_members ORDER BY position, id')
      .all();
  }

  findById(id: number): TeamMember | null {
    return (
      this.db
        .query<TeamMember, { id: number }>(
          'SELECT id, nick, role, show FROM team_members WHERE id = $id',
        )
        .get({ id }) ?? null
    );
  }

  /** Member with this nick (any case), if any. */
  findByNick(nick: string): TeamMember | null {
    return (
      this.db
        .query<TeamMember, { nick: string }>(
          'SELECT id, nick, role, show FROM team_members WHERE nick = $nick COLLATE NOCASE',
        )
        .get({ nick }) ?? null
    );
  }

  /** Program of the member with this nick (any case), if set. */
  showOf(nick: string): string | null {
    return (
      this.db
        .query<{ show: string | null }, { nick: string }>(
          'SELECT show FROM team_members WHERE nick = $nick COLLATE NOCASE',
        )
        .get({ nick })?.show ?? null
    );
  }

  /** Adds a member at the end of the list. */
  add(member: NewMember): TeamMember {
    const row = this.db
      .query<TeamMember, NewMember>(
        `INSERT INTO team_members (nick, role, show, position)
         VALUES ($nick, $role, $show, (SELECT COALESCE(MAX(position), -1) + 1 FROM team_members))
         RETURNING id, nick, role, show`,
      )
      .get(member);
    if (!row) throw new Error('team_insert_failed');
    return row;
  }

  update(id: number, member: NewMember): TeamMember | null {
    return (
      this.db
        .query<TeamMember, NewMember & { id: number }>(
          'UPDATE team_members SET nick = $nick, role = $role, show = $show WHERE id = $id RETURNING id, nick, role, show',
        )
        .get({ ...member, id }) ?? null
    );
  }

  remove(id: number): boolean {
    return this.db.query('DELETE FROM team_members WHERE id = $id').run({ id }).changes > 0;
  }

  /** Saves a new order; `ids` must be exactly the current members. */
  reorder(ids: number[]): void {
    const set = this.db.query('UPDATE team_members SET position = $position WHERE id = $id');
    this.db.transaction(() => {
      ids.forEach((id, position) => {
        set.run({ id, position });
      });
    })();
  }

  replaceAll(members: NewMember[]): void {
    const insert = this.db.query(
      'INSERT INTO team_members (nick, role, show, position) VALUES ($nick, $role, $show, $position)',
    );
    this.db.transaction(() => {
      this.db.exec('DELETE FROM team_members');
      members.forEach((m, position) => {
        insert.run({ nick: m.nick, role: m.role, show: m.show, position });
      });
    })();
  }
}
