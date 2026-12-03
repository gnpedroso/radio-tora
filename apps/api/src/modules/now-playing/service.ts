import type { NowPlaying, ScheduleSlot } from '@radio-tora/shared';
import { safeHttpUrl } from '../../lib/azuracast';
import { logger } from '../../lib/logger';
import { type AzuraNowPlaying, fetchAzuraNowPlaying, splitSongText } from './azuracast';

/** What now-playing needs to know about the schedule. */
export type CurrentShowSource = {
  current(): ScheduleSlot | null;
  refresh?(): Promise<void>;
};

/** Program set in the backoffice for a presenter (by nick), if any. */
export type PresenterShowLookup = (nick: string) => string | null;

type Listener = (np: NowPlaying) => void;

export type NowPlayingConfig = {
  azuracastUrl?: string;
  station: string;
  streamUrl?: string;
  intervalMs: number;
  autoDjName: string;
  autoDjShow: string;
};

/**
 * Fetches AzuraCast's now-playing on a fixed interval and keeps it in memory.
 * Every visitor reads from this cache: AzuraCast gets one request every few
 * seconds, no matter how many listeners there are.
 */
export class NowPlayingService {
  private snapshot: NowPlaying;
  private listeners = new Set<Listener>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;

  constructor(
    private readonly cfg: NowPlayingConfig,
    private readonly schedule: CurrentShowSource,
    private readonly fetcher: typeof fetchAzuraNowPlaying = fetchAzuraNowPlaying,
    private readonly presenterShow: PresenterShowLookup = () => null,
  ) {
    this.snapshot = this.build(null);
  }

  get current(): NowPlaying {
    return this.snapshot;
  }

  get subscriberCount(): number {
    return this.listeners.size;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  start() {
    const loop = async () => {
      await this.refresh();
      this.timer = setTimeout(loop, this.cfg.intervalMs);
    };
    void loop();
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  async refresh(): Promise<void> {
    await this.schedule.refresh?.(); // never throws; uses a 5-min cache
    let data: AzuraNowPlaying | null = null;
    if (this.cfg.azuracastUrl) {
      try {
        data = await this.fetcher(this.cfg.azuracastUrl, this.cfg.station);
        this.failures = 0;
      } catch (err) {
        this.failures++;
        if (this.failures === 1 || this.failures % 30 === 0) {
          logger.warn('azuracast_unreachable', { failures: this.failures, error: String(err) });
        }
        // Keep the last song for a few failures before showing off-air.
        if (this.failures < 3) return;
      }
    }
    const next = this.build(data);
    const changed =
      JSON.stringify({ ...next, updatedAt: '' }) !==
      JSON.stringify({ ...this.snapshot, updatedAt: '' });
    this.snapshot = next;
    if (changed) for (const fn of this.listeners) fn(next);
  }

  private liveShow(nick: string): string | null {
    try {
      return this.presenterShow(nick);
    } catch (err) {
      logger.warn('presenter_show_failed', { error: String(err) });
      return null;
    }
  }

  private build(data: AzuraNowPlaying | null): NowPlaying {
    const slot = this.schedule.current();
    const live = !!data?.live?.is_live;
    const online = data ? data.is_online !== false : false;
    const song = splitSongText(data?.now_playing?.song ?? {});

    const liveNick = (data?.live?.streamer_name || slot?.presenter || 'Ao vivo').slice(0, 32);
    const presenter = live
      ? {
          nick: liveNick,
          // Backoffice program first, then the AzuraCast schedule.
          show: this.liveShow(liveNick) ?? slot?.show ?? 'Ao vivo',
        }
      : {
          nick: this.cfg.autoDjName,
          show: slot && !slot.live ? slot.show : this.cfg.autoDjShow,
        };

    return {
      online,
      live,
      streamUrl: this.cfg.streamUrl ?? safeHttpUrl(data?.station?.listen_url),
      song: {
        title: song.title || 'Rádio Tora',
        artist: song.artist,
        art: safeHttpUrl(data?.now_playing?.song?.art),
      },
      elapsed: data?.now_playing?.elapsed ?? null,
      duration: data?.now_playing?.duration ?? null,
      listeners: data?.listeners?.current ?? null,
      presenter,
      updatedAt: new Date().toISOString(),
    };
  }
}
