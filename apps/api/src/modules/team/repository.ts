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
      .query<TeamMember, []>('SELECT id, nick, role FROM team_members ORDER BY position, id')
      .all();
  }

  replaceAll(members: NewMember[]): void {
    const insert = this.db.query(
      'INSERT INTO team_members (nick, role, position) VALUES ($nick, $role, $position)',
    );
    this.db.transaction(() => {
      this.db.exec('DELETE FROM team_members');
      members.forEach((m, position) => {
        insert.run({ nick: m.nick, role: m.role, position });
      });
    })();
  }
}
