import { z } from 'zod';
import { HABBO_NICK_REGEX } from './habbo';

/* ------------------------------------------------------------------ *
 * API contracts. Website and API both import from here: a single source
 * of truth for shapes and limits.
 * ------------------------------------------------------------------ */

/** Strips control characters and repeated spaces. */
export const cleanText = (max: number) =>
  z
    .string()
    .transform((s) =>
      s
        // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional removal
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

/** Minimum wait between two letters from the same nick or the same connection. */
export const LETTER_COOLDOWN_SECONDS = 5 * 60;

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
  /** Honeypot: invisible to humans. Bots tend to fill it. */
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

/** Schedule item from AzuraCast (AutoDJ playlists and live DJs). */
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
  /** Program shown in "no ar agora" while this person is live; null when not set. */
  show: z.string().nullable(),
});
export type TeamMember = z.infer<typeof teamMemberSchema>;

/** Upcoming event shown on the site (GET /events). Date and time are Brasília time. */
export const radioEventSchema = z.object({
  id: z.number().int(),
  /** YYYY-MM-DD */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** HH:MM, or null when the time is not set yet */
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable(),
  title: z.string(),
  details: z.string().nullable(),
});
export type RadioEvent = z.infer<typeof radioEventSchema>;
export const radioEventListSchema = z.object({ events: z.array(radioEventSchema) });

/** Top supporters on the site: only the position and the nick (amounts stay private). */
export const supporterRankSchema = z.object({ rank: z.number().int(), nick: z.string() });
export const supporterRankListSchema = z.object({ supporters: z.array(supporterRankSchema) });
export const TOP_SUPPORTERS = 10;

/** "Venha trabalhar conosco": public application form. */
export const APPLICATION_LIMITS = { message: 1000, minMessage: 20 } as const;
/** One application per nick and per connection in this window. */
export const APPLICATION_COOLDOWN_HOURS = 24;
export const applicationInputSchema = z.object({
  nick: habboNickSchema,
  message: cleanText(APPLICATION_LIMITS.message)
    .pipe(
      z
        .string()
        .min(
          APPLICATION_LIMITS.minMessage,
          `Conta um pouco mais sobre você (mínimo ${APPLICATION_LIMITS.minMessage} caracteres)`,
        ),
    )
    .refine((s) => !URL_LIKE.test(s), 'Links não são permitidos'),
  /** Honeypot: invisible to humans. */
  website: z.string().max(200).optional().default(''),
});
export type ApplicationInput = z.input<typeof applicationInputSchema>;

export const apiErrorSchema = z.object({ error: z.string() });
export type ApiError = z.infer<typeof apiErrorSchema>;
