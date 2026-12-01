import type { ScheduleSlot } from '@radio-tora/shared';
import { logger } from '../../lib/logger';
import { zonedParts } from '../../lib/time';
import { type AzuraScheduleItem, fetchAzuraSchedule } from './azuracast-schedule';

export type ScheduleConfig = {
  azuracastUrl?: string;
  station: string;
  timeZone: string;
  autoDjName: string;
  /** Por quanto tempo a agenda fica em cache. */
  ttlMs?: number;
};

const clip = (s: string | undefined, max: number) => (s ?? '').trim().slice(0, max);

/**
 * A programação é montada no AzuraCast (playlists e horários dos locutores)
 * e só lida aqui. Cache de 5 minutos: o AzuraCast recebe no máximo
 * 1 consulta a cada 5 min, não importa quantos visitantes existam.
 */
export class ScheduleService {
  private items: AzuraScheduleItem[] = [];
  private fetchedAt = 0;
  private inFlight: Promise<void> | null = null;

  constructor(
    private readonly cfg: ScheduleConfig,
    private readonly fetcher: typeof fetchAzuraSchedule = fetchAzuraSchedule,
  ) {}

  private get ttl() {
    return this.cfg.ttlMs ?? 5 * 60_000;
  }

  /** Atualiza o cache se estiver velho. Nunca lança: em erro, mantém o último. */
  async refresh(force = false): Promise<void> {
    if (!this.cfg.azuracastUrl) return;
    if (!force && Date.now() - this.fetchedAt < this.ttl) return;
    if (this.inFlight) return this.inFlight;
    const url = this.cfg.azuracastUrl;
    this.inFlight = (async () => {
      try {
        this.items = await this.fetcher(url, this.cfg.station);
        this.fetchedAt = Date.now();
      } catch (err) {
        // tenta de novo em 1 min, não a cada requisição
        this.fetchedAt = Date.now() - this.ttl + 60_000;
        logger.warn('azuracast_schedule_failed', { error: String(err) });
      } finally {
        this.inFlight = null;
      }
    })();
    return this.inFlight;
  }

  /** Itens que começam hoje (fuso da rádio) ou que estão no ar agora. */
  today(now = new Date()): ScheduleSlot[] {
    const today = zonedParts(this.cfg.timeZone, now).day;
    const nowSec = now.getTime() / 1000;
    return this.items
      .filter((i) => i.end_timestamp > i.start_timestamp)
      .filter(
        (i) =>
          zonedParts(this.cfg.timeZone, new Date(i.start_timestamp * 1000)).day === today ||
          (i.start_timestamp <= nowSec && nowSec < i.end_timestamp),
      )
      .sort((a, b) => a.start_timestamp - b.start_timestamp)
      .slice(0, 48)
      .map((i) => this.toSlot(i, nowSec));
  }

  /** Programa no ar agora (usado no "tocando agora"). */
  current(now = new Date()): ScheduleSlot | null {
    const nowSec = now.getTime() / 1000;
    const item = this.items.find((i) => i.start_timestamp <= nowSec && nowSec < i.end_timestamp);
    return item ? this.toSlot(item, nowSec) : null;
  }

  private toSlot(i: AzuraScheduleItem, nowSec: number): ScheduleSlot {
    const live = i.type === 'streamer';
    const show = clip(i.title || i.name, 60) || (live ? 'Ao vivo' : 'AutoDJ');
    return {
      id: `${i.type ?? 'item'}-${i.id}-${i.start_timestamp}`.slice(0, 80),
      start: zonedParts(this.cfg.timeZone, new Date(i.start_timestamp * 1000)).time,
      end: zonedParts(this.cfg.timeZone, new Date(i.end_timestamp * 1000)).time,
      show,
      presenter: live ? clip(i.name, 32) || show : this.cfg.autoDjName,
      live,
      isNow: i.start_timestamp <= nowSec && nowSec < i.end_timestamp,
    };
  }
}
