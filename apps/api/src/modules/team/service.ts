import {
  TEAM_LIMITS,
  type TeamMember,
  type TeamMemberInput,
  teamMemberInputSchema,
} from '@radio-tora/shared';
import { HttpError } from '../../lib/errors';
import type { HabboLookup } from '../../lib/habbo';
import type { TeamRepository } from './repository';

/**
 * Team shown on the website, managed by admins in the backoffice.
 * Nicks are checked in Habbo (official spelling kept; accepted as typed if Habbo is down)
 * and must be unique.
 */
export class TeamService {
  constructor(
    private readonly repo: TeamRepository,
    private readonly habbo: HabboLookup,
  ) {}

  list(): TeamMember[] {
    return this.repo.all();
  }

  async add(raw: TeamMemberInput): Promise<TeamMember> {
    if (this.repo.count() >= TEAM_LIMITS.members) {
      throw new HttpError(400, `A equipe já tem ${TEAM_LIMITS.members} pessoas.`);
    }
    const data = await this.checked(raw);
    if (this.repo.findByNick(data.nick)) {
      throw new HttpError(409, 'Essa pessoa já está na equipe.');
    }
    return this.repo.add(data);
  }

  async update(id: number, raw: TeamMemberInput): Promise<TeamMember> {
    if (!this.repo.findById(id)) throw new HttpError(404, 'Pessoa não encontrada na equipe');
    const data = await this.checked(raw);
    const other = this.repo.findByNick(data.nick);
    if (other && other.id !== id) throw new HttpError(409, 'Essa pessoa já está na equipe.');
    const updated = this.repo.update(id, data);
    if (!updated) throw new HttpError(404, 'Pessoa não encontrada na equipe');
    return updated;
  }

  remove(id: number): void {
    if (!this.repo.remove(id)) throw new HttpError(404, 'Pessoa não encontrada na equipe');
  }

  /** New order: must list every current member exactly once. */
  reorder(ids: number[]): TeamMember[] {
    const current = this.repo.all().map((m) => m.id);
    const same =
      ids.length === current.length &&
      new Set(ids).size === ids.length &&
      ids.every((id) => current.includes(id));
    if (!same) throw new HttpError(409, 'A equipe mudou enquanto você organizava. Recarregue.');
    this.repo.reorder(ids);
    return this.repo.all();
  }

  private async checked(raw: TeamMemberInput) {
    const input = teamMemberInputSchema.parse(raw);
    const found = await this.habbo(input.nick);
    if (found.status === 'not-found') {
      throw new HttpError(400, 'Não achamos esse nick no Habbo. Confere a grafia.');
    }
    return {
      nick: found.status === 'found' ? found.name : input.nick,
      role: input.role,
      show: input.show,
    };
  }
}
