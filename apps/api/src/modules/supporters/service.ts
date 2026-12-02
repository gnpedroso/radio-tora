import {
  type Supporter,
  type SupporterInput,
  supporterInputSchema,
  TOP_SUPPORTERS,
} from '@radio-tora/shared';
import { HttpError } from '../../lib/errors';
import type { HabboLookup } from '../../lib/habbo';
import type { SupportersRepository } from './repository';

const MAX_SUPPORTERS = 500;

/**
 * Top supporters. Admins register each person's support in Habbo coins; the website only
 * shows the position and the nick, never the amounts.
 */
export class SupportersService {
  constructor(
    private readonly repo: SupportersRepository,
    private readonly habbo: HabboLookup,
  ) {}

  /** Public ranking: position and nick only. */
  ranking(): { rank: number; nick: string }[] {
    return this.repo.top(TOP_SUPPORTERS).map((s, i) => ({ rank: i + 1, nick: s.nick }));
  }

  list(): Supporter[] {
    return this.repo.all();
  }

  async add(raw: SupporterInput): Promise<Supporter> {
    if (this.repo.count() >= MAX_SUPPORTERS) {
      throw new HttpError(400, 'Apoiadores demais na lista. Apague alguns antigos.');
    }
    const data = await this.checked(raw);
    if (this.repo.findByNick(data.nick)) {
      throw new HttpError(409, 'Essa pessoa já está na lista. Edite o valor dela.');
    }
    return this.repo.insert(data);
  }

  async update(id: number, raw: SupporterInput): Promise<Supporter> {
    const data = await this.checked(raw);
    const other = this.repo.findByNick(data.nick);
    if (other && other.id !== id) {
      throw new HttpError(409, 'Essa pessoa já está na lista.');
    }
    const updated = this.repo.update(id, data);
    if (!updated) throw new HttpError(404, 'Apoiador não encontrado');
    return updated;
  }

  remove(id: number): void {
    if (!this.repo.remove(id)) throw new HttpError(404, 'Apoiador não encontrado');
  }

  private async checked(raw: SupporterInput) {
    const input = supporterInputSchema.parse(raw);
    const found = await this.habbo(input.nick);
    if (found.status === 'not-found') {
      throw new HttpError(400, 'Não achamos esse nick no Habbo. Confere a grafia.');
    }
    return { nick: found.status === 'found' ? found.name : input.nick, coins: input.coins };
  }
}
