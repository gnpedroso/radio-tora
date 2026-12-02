import { createHash, randomBytes } from 'node:crypto';
import {
  INVITE_HOURS,
  type Invite,
  type StaffMember,
  type StaffRole,
  type StaffUpdate,
} from '@radio-tora/shared';
import { HttpError } from '../../lib/errors';
import type { HabboLookup } from '../../lib/habbo';
import { logger } from '../../lib/logger';
import type { DiscordProfile } from './discord-oauth';
import type { AuthRepository, StaffRecord } from './repository';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** Open invites at most, so a mistake cannot leave many valid links around. */
export const MAX_OPEN_INVITES = 10;

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Public shape (never exposes the Discord id). */
export const toPublic = ({ discordId: _hidden, ...member }: StaffRecord): StaffMember => member;

export type LoginResult =
  | { kind: 'session'; token: string; staff: StaffRecord }
  /** Not on the team and no invite: nothing is stored about them. */
  | { kind: 'no-access' }
  /** Came with an invite that was used, cancelled or expired. */
  | { kind: 'invalid-invite' };

export class AuthService {
  constructor(
    private readonly repo: AuthRepository,
    private readonly cfg: { bootstrapAdminIds: string[]; sessionDays: number },
    private readonly habbo: HabboLookup,
  ) {}

  /**
   * Links the logged-in person's Habbo nick (first access, or a change later).
   * The nick must exist in Habbo (official spelling is kept) and belong to nobody else on the
   * team. If Habbo cannot be reached, the nick is accepted as typed.
   */
  async setHabboNick(actor: StaffRecord, typed: string): Promise<StaffMember> {
    const found = await this.habbo(typed);
    if (found.status === 'not-found') {
      throw new HttpError(400, 'Não achamos esse nick no Habbo. Confere a grafia.');
    }
    const nick = found.status === 'found' ? found.name : typed;
    const owner = this.repo.findByHabboNick(nick);
    if (owner && owner.id !== actor.id) {
      throw new HttpError(409, 'Esse nick já está ligado a outra pessoa da equipe.');
    }
    this.repo.setHabboNick(actor.id, nick);
    logger.info('staff_habbo_linked', { staffId: actor.id, checked: found.status === 'found' });
    const updated = this.repo.findById(actor.id);
    if (!updated) throw new HttpError(404, 'Pessoa não encontrada');
    return toPublic(updated);
  }

  /**
   * Called after Discord confirms who the person is.
   * - Discord ids in BOOTSTRAP_ADMIN_DISCORD_IDS are always active admins (first access, recovery).
   * - Team members simply log in; an invite they carry is left untouched.
   * - Anyone else needs a valid invite: it is used up and gives them its role. Without one,
   *   they are turned away and nothing about them is stored.
   */
  login(profile: DiscordProfile, inviteToken?: string): LoginResult {
    const existing = this.repo.findByDiscordId(profile.id);
    if (existing) this.repo.updateProfile(existing.id, profile.name, profile.avatarHash);

    if (this.cfg.bootstrapAdminIds.includes(profile.id)) {
      const staff = existing ?? this.repo.insert(this.newStaff(profile, 'admin'));
      if (staff.status !== 'active' || staff.role !== 'admin') {
        this.repo.setAccess(staff.id, 'admin', 'active');
      }
      return this.sessionFor(staff.id);
    }

    if (existing?.status === 'active') return this.sessionFor(existing.id);

    if (!inviteToken) return { kind: 'no-access' };
    const invite = this.repo.claimInvite(hashToken(inviteToken));
    if (!invite) return { kind: 'invalid-invite' };

    let staffId: number;
    if (existing) {
      this.repo.setAccess(existing.id, invite.role, 'active');
      staffId = existing.id;
    } else {
      staffId = this.repo.insert(this.newStaff(profile, invite.role)).id;
    }
    this.repo.setInviteUser(invite.id, staffId);
    logger.info('staff_invite_used', { inviteId: invite.id, staffId, role: invite.role });
    return this.sessionFor(staffId);
  }

  private newStaff(profile: DiscordProfile, role: StaffRole) {
    return {
      discordId: profile.id,
      name: profile.name,
      avatarHash: profile.avatarHash,
      role,
      status: 'active' as const,
    };
  }

  private sessionFor(staffId: number): LoginResult {
    const staff = this.repo.findById(staffId);
    if (!staff || staff.status !== 'active') return { kind: 'no-access' };
    return { kind: 'session', token: this.startSession(staff.id), staff };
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

  /** New single-use invite. The token goes into the link and is never stored in clear. */
  createInvite(actor: StaffRecord, role: StaffRole): { invite: Invite; token: string } {
    if (this.repo.listOpenInvites().length >= MAX_OPEN_INVITES) {
      throw new HttpError(400, 'Já tem muitos convites abertos. Cancele algum antes.');
    }
    const token = newToken();
    const invite = this.repo.createInvite(
      hashToken(token),
      role,
      actor.id,
      new Date(Date.now() + INVITE_HOURS * HOUR),
    );
    logger.info('staff_invite_created', { inviteId: invite.id, actorId: actor.id, role });
    return { invite, token };
  }

  listInvites(): Invite[] {
    return this.repo.listOpenInvites();
  }

  revokeInvite(actor: StaffRecord, id: number): void {
    if (!this.repo.revokeInvite(id)) throw new HttpError(404, 'Convite não encontrado');
    logger.info('staff_invite_revoked', { inviteId: id, actorId: actor.id });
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

    const status = change.status ?? target.status;
    const role = change.role ?? target.role;
    this.repo.setAccess(target.id, role, status);
    // Removing access ends the person's open sessions at once.
    if (status !== 'active') this.repo.deleteSessionsOf(target.id);
    logger.info('staff_updated', { actorId: actor.id, staffId: target.id, role, status });

    const updated = this.repo.findById(target.id);
    if (!updated) throw new HttpError(404, 'Pessoa não encontrada');
    return toPublic(updated);
  }
}
