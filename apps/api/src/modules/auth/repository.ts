import type { StaffMember, StaffRole, StaffStatus } from '@radio-tora/shared';
import type { DB } from '../../db/client';

type StaffRow = {
  id: number;
  discord_id: string;
  name: string;
  avatar_hash: string | null;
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
  role: r.role,
  status: r.status,
  createdAt: r.created_at,
  lastLoginAt: r.last_login_at,
});

const COLUMNS = 'id, discord_id, name, avatar_hash, role, status, created_at, last_login_at';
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
    role: StaffRole | null;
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

  touchLogin(id: number): void {
    this.db
      .query('UPDATE staff SET last_login_at = $now WHERE id = $id')
      .run({ id, now: nowIso() });
  }

  setAccess(id: number, role: StaffRole | null, status: StaffStatus): void {
    this.db
      .query('UPDATE staff SET role = $role, status = $status WHERE id = $id')
      .run({ id, role, status });
  }

  /** Pending requests first, then active, then disabled; newest first inside each group. */
  list(): StaffRecord[] {
    return this.db
      .query<StaffRow, []>(
        `SELECT ${COLUMNS} FROM staff
         ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END,
                  created_at DESC`,
      )
      .all()
      .map(toStaff);
  }

  /** Keeps at most `max` pending requests (drops the oldest): no unbounded growth. */
  prunePending(max: number): void {
    this.db
      .query(
        `DELETE FROM staff WHERE id IN (
           SELECT id FROM staff WHERE status = 'pending'
           ORDER BY created_at DESC LIMIT -1 OFFSET $max)`,
      )
      .run({ max });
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
        `SELECT s.id, s.discord_id, s.name, s.avatar_hash, s.role, s.status, s.created_at, s.last_login_at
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

  purgeExpiredSessions(): number {
    return this.db.query('DELETE FROM sessions WHERE expires_at <= $now').run({ now: nowIso() })
      .changes;
  }
}
