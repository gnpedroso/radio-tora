import { z } from 'zod';
import {
  cleanText,
  habboNickSchema,
  letterSchema,
  letterStatusSchema,
  radioEventSchema,
  teamMemberSchema,
} from './schemas';

/**
 * Backoffice contracts (team area at /backoffice).
 * Login is done with Discord; people get in through a single-use invite link from an admin,
 * and from then on simply log in with their Discord account.
 */

/** admin: manages the whole site. locutor: letters only. */
export const staffRoleSchema = z.enum(['admin', 'locutor']);
export type StaffRole = z.infer<typeof staffRoleSchema>;

/** disabled: access removed (an admin can give it back, or send a new invite). */
export const staffStatusSchema = z.enum(['active', 'disabled']);
export type StaffStatus = z.infer<typeof staffStatusSchema>;

export const staffMemberSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
  /** Habbo nick linked to this Discord account (asked on first access). */
  habboNick: z.string().nullable(),
  role: staffRoleSchema,
  status: staffStatusSchema,
  createdAt: z.string(),
  lastLoginAt: z.string().nullable(),
});
export type StaffMember = z.infer<typeof staffMemberSchema>;

/** GET /auth/me */
export const meSchema = z.object({
  user: staffMemberSchema.extend({ role: staffRoleSchema, status: z.literal('active') }),
});
export type Me = z.infer<typeof meSchema>;

/** GET /backoffice/letters */
export const letterListQuerySchema = z.object({
  status: letterStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.coerce.number().int().positive().optional(),
});
export const letterListSchema = z.object({
  letters: z.array(letterSchema),
  counts: z.record(letterStatusSchema, z.number().int()),
});
export type LetterList = z.infer<typeof letterListSchema>;

/** PATCH /backoffice/letters/:id */
export const letterStatusUpdateSchema = z.object({ status: letterStatusSchema });

/** GET /backoffice/staff */
export const staffListSchema = z.object({ staff: z.array(staffMemberSchema) });

/** PATCH /backoffice/staff/:id — change role, remove or give back access. */
export const staffUpdateSchema = z
  .object({
    role: staffRoleSchema.optional(),
    status: z.enum(['active', 'disabled']).optional(),
  })
  .refine((v) => v.role !== undefined || v.status !== undefined, 'Nada para mudar');
export type StaffUpdate = z.infer<typeof staffUpdateSchema>;

/** How long an invite link stays valid. */
export const INVITE_HOURS = 24;

/** Open invite (the link itself is shown only once, when created). */
export const inviteSchema = z.object({
  id: z.number().int(),
  role: staffRoleSchema,
  createdBy: z.string().nullable(),
  createdAt: z.string(),
  expiresAt: z.string(),
});
export type Invite = z.infer<typeof inviteSchema>;

/** POST /backoffice/invites */
export const inviteCreateSchema = z.object({ role: staffRoleSchema });
export const inviteCreatedSchema = z.object({ invite: inviteSchema, url: z.string() });

/** GET /backoffice/invites */
export const inviteListSchema = z.object({ invites: z.array(inviteSchema) });

/** Invite tokens: 32 random bytes in base64url. */
export const INVITE_TOKEN_REGEX = /^[A-Za-z0-9_-]{43}$/;

/** PUT /auth/me/habbo — link (or change) your own Habbo nick. */
export const habboNickUpdateSchema = z.object({ habboNick: habboNickSchema });

// ---------------------------------------------------------------- team (admin)

export const TEAM_LIMITS = { role: 32, show: 40, members: 30 } as const;

/** POST /backoffice/team and PATCH /backoffice/team/:id */
export const teamMemberInputSchema = z.object({
  nick: habboNickSchema,
  role: cleanText(TEAM_LIMITS.role).pipe(z.string().min(1, 'Diga o cargo')),
  /** Program name shown while live; empty or missing means none. */
  show: cleanText(TEAM_LIMITS.show)
    .optional()
    .transform((s) => s || null),
});
export type TeamMemberInput = z.input<typeof teamMemberInputSchema>;

/** PUT /backoffice/team/order: every member id, in the new order. */
export const teamOrderSchema = z.object({
  ids: z.array(z.number().int().positive()).max(TEAM_LIMITS.members),
});

export const teamListSchema = z.object({ members: z.array(teamMemberSchema) });

// ---------------------------------------------------------------- events (admin)

export const EVENT_LIMITS = { title: 60, details: 140 } as const;

/** A real calendar date (YYYY-MM-DD). */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida')
  .refine((d) => {
    const [y, m, day] = d.split('-').map(Number) as [number, number, number];
    const t = new Date(Date.UTC(y, m - 1, day));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === day;
  }, 'Data inválida');

/** POST /backoffice/events and PATCH /backoffice/events/:id */
export const radioEventInputSchema = z.object({
  date: isoDate,
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida')
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  title: cleanText(EVENT_LIMITS.title).pipe(z.string().min(2, 'Dê um título ao evento')),
  details: cleanText(EVENT_LIMITS.details)
    .nullable()
    .optional()
    .transform((v) => v || null),
});
export type RadioEventInput = z.input<typeof radioEventInputSchema>;

/** GET /backoffice/events: upcoming first, then the last 30 days. */
export const radioEventAdminListSchema = z.object({
  upcoming: z.array(radioEventSchema),
  past: z.array(radioEventSchema),
});

// ---------------------------------------------------------------- supporters (admin)

/** Support is counted in Habbo coins ("moedas"). */
export const supporterSchema = z.object({
  id: z.number().int(),
  nick: z.string(),
  coins: z.number().int(),
});
export type Supporter = z.infer<typeof supporterSchema>;
export const supporterListSchema = z.object({ supporters: z.array(supporterSchema) });

/** POST /backoffice/supporters and PATCH /backoffice/supporters/:id */
export const supporterInputSchema = z.object({
  nick: habboNickSchema,
  coins: z.coerce
    .number()
    .int('Use um número inteiro de moedas')
    .min(0, 'O valor não pode ser negativo')
    .max(100_000_000, 'Valor alto demais'),
});
export type SupporterInput = z.input<typeof supporterInputSchema>;

// ---------------------------------------------------------------- applications (admin)

export const applicationStatusSchema = z.enum(['new', 'read', 'archived']);
export type ApplicationStatus = z.infer<typeof applicationStatusSchema>;

export const applicationSchema = z.object({
  id: z.number().int(),
  nick: z.string(),
  message: z.string(),
  status: applicationStatusSchema,
  createdAt: z.string(),
});
export type Application = z.infer<typeof applicationSchema>;

export const applicationListSchema = z.object({
  applications: z.array(applicationSchema),
  counts: z.record(applicationStatusSchema, z.number().int()),
});
export const applicationStatusUpdateSchema = z.object({ status: applicationStatusSchema });
