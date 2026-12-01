import type { NowPlaying, ScheduleSlot } from '@radio-tora/shared';
import { safeHttpUrl } from '../../lib/azuracast';
import { logger } from '../../lib/logger';
import { type AzuraNowPlaying, fetchAzuraNowPlaying, splitSongText } from './azuracast';

/** O que o "tocando agora" precisa saber da programação. */
export type CurrentShowSource = {
  current(): ScheduleSlot | null;
  refresh?(): Promise<void>;
};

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
 * Busca o "tocando agora" no AzuraCast num intervalo fixo e guarda em memória.
 * Todos os visitantes leem deste cache: o AzuraCast recebe 1 requisição a cada
 * poucos segundos, não importa quantos ouvintes existam.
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
    await this.schedule.refresh?.(); // nunca lança; usa cache de 5 min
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
        // Mantém a última música por algumas falhas antes de mostrar offline.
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

  private build(data: AzuraNowPlaying | null): NowPlaying {
    const slot = this.schedule.current();
    const live = !!data?.live?.is_live;
    const online = data ? data.is_online !== false : false;
    const song = splitSongText(data?.now_playing?.song ?? {});

    const presenter = live
      ? {
          nick: (data?.live?.streamer_name || slot?.presenter || 'Ao vivo').slice(0, 32),
          show: slot?.show ?? 'Ao vivo',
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
