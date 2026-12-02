import { createHash, randomBytes } from 'node:crypto';
import type { StaffMember, StaffUpdate } from '@radio-tora/shared';
import { HttpError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import type { DiscordProfile } from './discord-oauth';
import type { AuthRepository, StaffRecord } from './repository';

const DAY = 24 * 60 * 60 * 1000;
/** Pending access requests kept at most (oldest dropped): nobody can fill the table. */
export const MAX_PENDING = 50;

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Public shape (never exposes the Discord id). */
export const toPublic = ({ discordId: _hidden, ...member }: StaffRecord): StaffMember => member;

export type LoginResult =
  | { kind: 'session'; token: string; staff: StaffRecord }
  | { kind: 'pending' }
  | { kind: 'disabled' };

export class AuthService {
  constructor(
    private readonly repo: AuthRepository,
    private readonly cfg: { bootstrapAdminIds: string[]; sessionDays: number },
  ) {}

  /**
   * Called after Discord confirms who the person is.
   * - Discord ids listed in BOOTSTRAP_ADMIN_DISCORD_IDS are always active admins (recovery).
   * - Unknown people become a pending request for an admin to approve.
   */
  login(profile: DiscordProfile): LoginResult {
    const bootstrap = this.cfg.bootstrapAdminIds.includes(profile.id);
    let staff = this.repo.findByDiscordId(profile.id);

    if (!staff) {
      staff = this.repo.insert({
        discordId: profile.id,
        name: profile.name,
        avatarHash: profile.avatarHash,
        role: bootstrap ? 'admin' : null,
        status: bootstrap ? 'active' : 'pending',
      });
      if (!bootstrap) {
        this.repo.prunePending(MAX_PENDING);
        logger.info('staff_access_requested', { staffId: staff.id });
      }
    } else {
      this.repo.updateProfile(staff.id, profile.name, profile.avatarHash);
      if (bootstrap && (staff.status !== 'active' || staff.role !== 'admin')) {
        this.repo.setAccess(staff.id, 'admin', 'active');
      }
    }

    const current = this.repo.findById(staff.id);
    if (!current || current.status === 'pending') return { kind: 'pending' };
    if (current.status === 'disabled') return { kind: 'disabled' };
    return { kind: 'session', token: this.startSession(current.id), staff: current };
  }

  startSession(staffId: number): string {
    const token = newToken();
    this.repo.createSession(
      hashToken(token),
      staffId,
      new Date(Date.now() + this.cfg.sessionDays * DAY),
    );
    this.repo.touchLogin(staffId);
    logger.info('staff_login', { staffId });
    return token;
  }

  /** Active staff for a session token; role and status are read fresh on every request. */
  staffForToken(token: string | undefined): StaffRecord | null {
    if (!token || token.length > 100) return null;
    return this.repo.findSessionStaff(hashToken(token));
  }

  logout(token: string): void {
    this.repo.deleteSession(hashToken(token));
  }

  logoutEverywhere(staffId: number): void {
    this.repo.deleteSessionsOf(staffId);
    logger.info('staff_logout_all', { staffId });
  }

  listStaff(): StaffMember[] {
    return this.repo.list().map(toPublic);
  }

  /**
   * Admin changes someone's access. Nobody changes their own access, so the admin making the
   * change always remains: the site can never end up without an admin.
   */
  updateStaff(actor: StaffRecord, targetId: number, change: StaffUpdate): StaffMember {
    if (actor.id === targetId) {
      throw new HttpError(400, 'Você não pode mudar o seu próprio acesso.');
    }
    const target = this.repo.findById(targetId);
    if (!target) throw new HttpError(404, 'Pessoa não encontrada');

    const status = change.status ?? (target.status === 'pending' ? 'pending' : target.status);
    const role = change.role ?? target.role;
    if (status === 'active' && !role) {
      throw new HttpError(400, 'Escolha o papel: Admin ou Locutor.');
    }
    this.repo.setAccess(target.id, role, status);
    // Any change ends the person's open sessions only when access is removed.
    if (status !== 'active') this.repo.deleteSessionsOf(target.id);
    logger.info('staff_updated', { actorId: actor.id, staffId: target.id, role, status });

    const updated = this.repo.findById(target.id);
    if (!updated) throw new HttpError(404, 'Pessoa não encontrada');
    return toPublic(updated);
  }
}
