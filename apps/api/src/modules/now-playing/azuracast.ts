import { z } from 'zod';
import { fetchAzuraJson } from '../../lib/azuracast';

/**
 * Só os campos que usamos da API pública do AzuraCast
 * (GET /api/nowplaying/{station}). Tudo opcional: se o AzuraCast mudar algo,
 * a rádio continua funcionando com valores padrão.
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

/** Converte "Artista - Música" quando o AzuraCast não separa os campos. */
export function splitSongText(song: { title?: string; artist?: string; text?: string } = {}) {
  if (song.title || song.artist) return { title: clip(song.title), artist: clip(song.artist) };
  const [artist, ...rest] = (song.text ?? '').split(' - ');
  return rest.length
    ? { title: clip(rest.join(' - ')), artist: clip(artist) }
    : { title: clip(song.text), artist: '' };
}
