import { z } from 'zod';
import { fetchAzuraJson } from '../../lib/azuracast';

/**
 * Only the fields we use from AzuraCast's public API
 * (GET /api/nowplaying/{station}). Everything optional: if AzuraCast changes
 * something, the radio keeps working with defaults.
 */
export const azuraNowPlayingSchema = z.object({
  is_online: z.boolean().optional(),
  station: z.object({ listen_url: z.string().optional() }).partial().optional(),
  listeners: z.object({ current: z.number().optional() }).partial().optional(),
  live: z
    .object({ is_live: z.boolean().optional(), streamer_name: z.string().optional() })
    .partial()
    .optional(),
  now_playing: z
    .object({
      elapsed: z.number().nullable().optional(),
      duration: z.number().nullable().optional(),
      song: z
        .object({
          title: z.string().optional(),
          artist: z.string().optional(),
          text: z.string().optional(),
          art: z.string().optional(),
        })
        .partial()
        .optional(),
    })
    .partial()
    .nullable()
    .optional(),
});
export type AzuraNowPlaying = z.infer<typeof azuraNowPlayingSchema>;

export function fetchAzuraNowPlaying(baseUrl: string, station: string): Promise<AzuraNowPlaying> {
  return fetchAzuraJson(
    baseUrl,
    `/api/nowplaying/${encodeURIComponent(station)}`,
    azuraNowPlayingSchema,
  );
}

const clip = (s: string | undefined, max = 200) => (s ?? '').slice(0, max);

/** Splits "Artist - Song" when AzuraCast does not separate the fields. */
export function splitSongText(song: { title?: string; artist?: string; text?: string } = {}) {
  if (song.title || song.artist) return { title: clip(song.title), artist: clip(song.artist) };
  const [artist, ...rest] = (song.text ?? '').split(' - ');
  return rest.length
    ? { title: clip(rest.join(' - ')), artist: clip(artist) }
    : { title: clip(song.text), artist: '' };
}
