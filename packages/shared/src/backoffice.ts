import { z } from 'zod';
import { letterSchema, letterStatusSchema } from './schemas';

/**
 * Backoffice contracts (team area at /backoffice).
 * Login is done with Discord; access is granted by an admin.
 */

/** admin: manages the whole site. locutor: letters only. */
export const staffRoleSchema = z.enum(['admin', 'locutor']);
export type StaffRole = z.infer<typeof staffRoleSchema>;

/** pending: logged in once, waiting for an admin. disabled: access removed. */
export const staffStatusSchema = z.enum(['pending', 'active', 'disabled']);
export type StaffStatus = z.infer<typeof staffStatusSchema>;

export const staffMemberSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
  role: staffRoleSchema.nullable(),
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

/** PATCH /backoffice/staff/:id — approve, change role, disable or re-enable. */
export const staffUpdateSchema = z
  .object({
    role: staffRoleSchema.optional(),
    status: z.enum(['active', 'disabled']).optional(),
  })
  .refine((v) => v.role !== undefined || v.status !== undefined, 'Nada para mudar');
export type StaffUpdate = z.infer<typeof staffUpdateSchema>;
