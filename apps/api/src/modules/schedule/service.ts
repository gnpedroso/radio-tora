import type { ScheduleSlot } from '@radio-tora/shared';
import { logger } from '../../lib/logger';
import { zonedParts } from '../../lib/time';
import { type AzuraScheduleItem, fetchAzuraSchedule } from './azuracast-schedule';

export type ScheduleConfig = {
  azuracastUrl?: string;
  station: string;
  timeZone: string;
  autoDjName: string;
  /** How long the schedule stays cached. */
  ttlMs?: number;
};

const clip = (s: string | undefined, max: number) => (s ?? '').trim().slice(0, max);

/**
 * The schedule is built in AzuraCast (playlists and DJ slots) and only read
 * here. 5-minute cache: AzuraCast gets at most one request every 5 min, no
 * matter how many visitors there are.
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

  /** Refreshes the cache when stale. Never throws: on error, keeps the last one. */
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
        // retry in 1 min, not on every request
        this.fetchedAt = Date.now() - this.ttl + 60_000;
        logger.warn('azuracast_schedule_failed', { error: String(err) });
      } finally {
        this.inFlight = null;
      }
    })();
    return this.inFlight;
  }

  /** Items starting today (radio's timezone) or on air right now. */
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

  /** Show on air right now (used by now-playing). */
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
