import type { Invite, StaffMember, StaffRole, StaffStatus } from '@radio-tora/shared';
import type { DB } from '../../db/client';

type StaffRow = {
  id: number;
  discord_id: string;
  name: string;
  avatar_hash: string | null;
  habbo_nick: string | null;
  role: StaffRole | null;
  status: StaffStatus;
  created_at: string;
  last_login_at: string | null;
};

export type StaffRecord = StaffMember & { discordId: string };

const AVATAR_HASH = /^(a_)?[0-9a-f]{32}$/;

/** Discord CDN avatar URL; only well-formed ids and hashes are turned into a URL. */
export function discordAvatarUrl(discordId: string, hash: string | null): string | null {
  if (!hash || !AVATAR_HASH.test(hash) || !/^\d{5,25}$/.test(discordId)) return null;
  return `https://cdn.discordapp.com/avatars/${discordId}/${hash}.png?size=64`;
}

const toStaff = (r: StaffRow): StaffRecord => ({
  id: r.id,
  discordId: r.discord_id,
  name: r.name,
  avatarUrl: discordAvatarUrl(r.discord_id, r.avatar_hash),
  habboNick: r.habbo_nick,
  // Rows always have a role now (access requests without one no longer exist).
  role: r.role ?? 'locutor',
  status: r.status,
  createdAt: r.created_at,
  lastLoginAt: r.last_login_at,
});

const COLUMNS =
  'id, discord_id, name, avatar_hash, habbo_nick, role, status, created_at, last_login_at';
const nowIso = () => new Date().toISOString();

export class AuthRepository {
  constructor(private readonly db: DB) {}

  findByDiscordId(discordId: string): StaffRecord | null {
    const row = this.db
      .query<StaffRow, { discordId: string }>(
        `SELECT ${COLUMNS} FROM staff WHERE discord_id = $discordId`,
      )
      .get({ discordId });
    return row ? toStaff(row) : null;
  }

  findById(id: number): StaffRecord | null {
    const row = this.db
      .query<StaffRow, { id: number }>(`SELECT ${COLUMNS} FROM staff WHERE id = $id`)
      .get({ id });
    return row ? toStaff(row) : null;
  }

  insert(data: {
    discordId: string;
    name: string;
    avatarHash: string | null;
    role: StaffRole;
    status: StaffStatus;
  }): StaffRecord {
    const row = this.db
      .query<StaffRow, typeof data>(
        `INSERT INTO staff (discord_id, name, avatar_hash, role, status)
         VALUES ($discordId, $name, $avatarHash, $role, $status)
         RETURNING ${COLUMNS}`,
      )
      .get(data);
    if (!row) throw new Error('staff_insert_failed');
    return toStaff(row);
  }

  /** Refreshes the Discord profile (name and avatar may change). */
  updateProfile(id: number, name: string, avatarHash: string | null): void {
    this.db
      .query('UPDATE staff SET name = $name, avatar_hash = $avatarHash WHERE id = $id')
      .run({ id, name, avatarHash });
  }

  /** Team member already using this Habbo nick (any case), if any. */
  findByHabboNick(nick: string): StaffRecord | null {
    const row = this.db
      .query<StaffRow, { nick: string }>(
        `SELECT ${COLUMNS} FROM staff WHERE habbo_nick = $nick COLLATE NOCASE`,
      )
      .get({ nick });
    return row ? toStaff(row) : null;
  }

  setHabboNick(id: number, nick: string): void {
    this.db.query('UPDATE staff SET habbo_nick = $nick WHERE id = $id').run({ id, nick });
  }

  touchLogin(id: number): void {
    this.db
      .query('UPDATE staff SET last_login_at = $now WHERE id = $id')
      .run({ id, now: nowIso() });
  }

  setAccess(id: number, role: StaffRole, status: StaffStatus): void {
    this.db
      .query('UPDATE staff SET role = $role, status = $status WHERE id = $id')
      .run({ id, role, status });
  }

  /** Active people first, then those without access; oldest first inside each group. */
  list(): StaffRecord[] {
    return this.db
      .query<StaffRow, []>(
        `SELECT ${COLUMNS} FROM staff
         ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, created_at ASC`,
      )
      .all()
      .map(toStaff);
  }

  // ---------- sessions ----------

  createSession(tokenHash: string, staffId: number, expiresAt: Date): void {
    this.db
      .query(
        'INSERT INTO sessions (token_hash, staff_id, expires_at) VALUES ($tokenHash, $staffId, $expiresAt)',
      )
      .run({ tokenHash, staffId, expiresAt: expiresAt.toISOString() });
  }

  /** Active staff member owning a valid session, or null. */
  findSessionStaff(tokenHash: string): StaffRecord | null {
    const row = this.db
      .query<StaffRow, { tokenHash: string; now: string }>(
        `SELECT s.id, s.discord_id, s.name, s.avatar_hash, s.habbo_nick, s.role, s.status, s.created_at, s.last_login_at
         FROM sessions x JOIN staff s ON s.id = x.staff_id
         WHERE x.token_hash = $tokenHash AND x.expires_at > $now AND s.status = 'active'`,
      )
      .get({ tokenHash, now: nowIso() });
    return row ? toStaff(row) : null;
  }

  deleteSession(tokenHash: string): void {
    this.db.query('DELETE FROM sessions WHERE token_hash = $tokenHash').run({ tokenHash });
  }

  deleteSessionsOf(staffId: number): void {
    this.db.query('DELETE FROM sessions WHERE staff_id = $staffId').run({ staffId });
  }

  // ---------- invites ----------

  createInvite(tokenHash: string, role: StaffRole, createdBy: number, expiresAt: Date): Invite {
    const row = this.db
      .query<
        { id: number },
        { tokenHash: string; role: string; createdBy: number; expiresAt: string }
      >(
        `INSERT INTO invites (token_hash, role, created_by, expires_at)
         VALUES ($tokenHash, $role, $createdBy, $expiresAt) RETURNING id`,
      )
      .get({ tokenHash, role, createdBy, expiresAt: expiresAt.toISOString() });
    const invite = row ? this.listOpenInvites().find((i) => i.id === row.id) : undefined;
    if (!invite) throw new Error('invite_insert_failed');
    return invite;
  }

  /** Invites not used, not cancelled and not expired. The token itself is never stored. */
  listOpenInvites(): Invite[] {
    return this.db
      .query<
        {
          id: number;
          role: StaffRole;
          created_by: string | null;
          created_at: string;
          expires_at: string;
        },
        { now: string }
      >(
        `SELECT i.id, i.role, s.name AS created_by, i.created_at, i.expires_at
         FROM invites i LEFT JOIN staff s ON s.id = i.created_by
         WHERE i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > $now
         ORDER BY i.created_at DESC`,
      )
      .all({ now: nowIso() })
      .map((r) => ({
        id: r.id,
        role: r.role,
        createdBy: r.created_by,
        createdAt: r.created_at,
        expiresAt: r.expires_at,
      }));
  }

  revokeInvite(id: number): boolean {
    return (
      this.db
        .query(
          `UPDATE invites SET revoked_at = $now
           WHERE id = $id AND used_at IS NULL AND revoked_at IS NULL`,
        )
        .run({ id, now: nowIso() }).changes > 0
    );
  }

  /**
   * Claims an open invite in one statement (only the first caller gets it, even if two people
   * use the same link at the same time). Returns its role, or null if it is not usable.
   */
  claimInvite(tokenHash: string): { id: number; role: StaffRole } | null {
    return (
      this.db
        .query<{ id: number; role: StaffRole }, { tokenHash: string; now: string }>(
          `UPDATE invites SET used_at = $now
           WHERE token_hash = $tokenHash AND used_at IS NULL AND revoked_at IS NULL
             AND expires_at > $now
           RETURNING id, role`,
        )
        .get({ tokenHash, now: nowIso() }) ?? null
    );
  }

  setInviteUser(inviteId: number, staffId: number): void {
    this.db
      .query('UPDATE invites SET used_by = $staffId WHERE id = $inviteId')
      .run({ inviteId, staffId });
  }

  /** Invites used, cancelled or expired more than 30 days ago (no longer useful). */
  purgeOldInvites(): number {
    const before = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    return this.db
      .query(
        `DELETE FROM invites
         WHERE COALESCE(used_at, revoked_at, expires_at) < $before
           AND (used_at IS NOT NULL OR revoked_at IS NOT NULL OR expires_at < $before)`,
      )
      .run({ before }).changes;
  }

  purgeExpiredSessions(): number {
    return this.db.query('DELETE FROM sessions WHERE expires_at <= $now').run({ now: nowIso() })
      .changes;
  }
}
