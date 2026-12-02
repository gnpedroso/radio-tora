import { z } from 'zod';
import { habboNickSchema, letterSchema, letterStatusSchema } from './schemas';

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
