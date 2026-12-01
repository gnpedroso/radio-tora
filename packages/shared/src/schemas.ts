import { z } from 'zod';
import { HABBO_NICK_REGEX } from './habbo';

/* ------------------------------------------------------------------ *
 * Contratos da API. Front e back importam daqui: uma única fonte da
 * verdade para formatos e limites.
 * ------------------------------------------------------------------ */

/** Remove caracteres de controle e espaços repetidos. */
const cleanText = (max: number) =>
  z
    .string()
    .transform((s) =>
      s
        // biome-ignore lint/suspicious/noControlCharactersInRegex: remoção intencional
        .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u206F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .pipe(z.string().max(max));

export const LIMITS = {
  nick: 32,
  song: 120,
  message: 160,
} as const;

const URL_LIKE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|br|gg|io|xyz|me|tk|ly)\b)/i;

export const habboNickSchema = z.string().trim().regex(HABBO_NICK_REGEX, 'Nick inválido');

export const letterInputSchema = z.object({
  nick: habboNickSchema,
  song: cleanText(LIMITS.song)
    .pipe(z.string().min(2, 'Diga qual música você quer'))
    .refine((s) => !URL_LIKE.test(s), 'Links não são permitidos'),
  message: cleanText(LIMITS.message)
    .optional()
    .default('')
    .refine((s) => !URL_LIKE.test(s), 'Links não são permitidos no recado'),
  /** Honeypot: campo invisível para humanos. Bots costumam preencher. */
  website: z.string().max(200).optional().default(''),
});
export type LetterInput = z.input<typeof letterInputSchema>;
export type LetterData = z.output<typeof letterInputSchema>;

export const letterStatusSchema = z.enum(['new', 'read', 'played', 'rejected']);
export type LetterStatus = z.infer<typeof letterStatusSchema>;

export const letterSchema = z.object({
  id: z.number().int(),
  nick: z.string(),
  song: z.string(),
  message: z.string(),
  status: letterStatusSchema,
  createdAt: z.string(),
});
export type Letter = z.infer<typeof letterSchema>;

export const nowPlayingSchema = z.object({
  online: z.boolean(),
  live: z.boolean(),
  streamUrl: z.string().nullable(),
  song: z.object({
    title: z.string(),
    artist: z.string(),
    art: z.string().nullable(),
  }),
  elapsed: z.number().nullable(),
  duration: z.number().nullable(),
  listeners: z.number().int().nullable(),
  presenter: z.object({ nick: z.string(), show: z.string() }),
  updatedAt: z.string(),
});
export type NowPlaying = z.infer<typeof nowPlayingSchema>;

/** Item da agenda, vindo do AzuraCast (playlists do AutoDJ e locutores ao vivo). */
export const scheduleSlotSchema = z.object({
  id: z.string(),
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
  show: z.string(),
  presenter: z.string(),
  live: z.boolean(),
  isNow: z.boolean(),
});
export type ScheduleSlot = z.infer<typeof scheduleSlotSchema>;

export const scheduleTodaySchema = z.object({
  timeZone: z.string(),
  slots: z.array(scheduleSlotSchema),
});
export type ScheduleToday = z.infer<typeof scheduleTodaySchema>;

export const teamMemberSchema = z.object({
  id: z.number().int(),
  nick: z.string(),
  role: z.string(),
});
export type TeamMember = z.infer<typeof teamMemberSchema>;

export const rankingEntrySchema = z.object({
  nick: z.string(),
  letters: z.number().int(),
});
export type RankingEntry = z.infer<typeof rankingEntrySchema>;

export const apiErrorSchema = z.object({ error: z.string() });
export type ApiError = z.infer<typeof apiErrorSchema>;
