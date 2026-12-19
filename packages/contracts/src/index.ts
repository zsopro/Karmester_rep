import { z } from "zod";

/**
 * Shared health response contract. API and monitoring clients use one schema
 * so service status is not duplicated as an untyped string shape.
 */
export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.string().min(1)
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

const normalizedEmailSchema = z.string()
  .trim()
  .email()
  .max(320)
  .transform((email) => email.toLowerCase());

/**
 * Public authentication inputs are normalized and bounded at the boundary.
 * Passwords are never trimmed or transformed because whitespace can be part
 * of a user's secret.
 */
export const registerRequestSchema = z.object({
  email: normalizedEmailSchema,
  password: z.string().min(12).max(256),
  tenantName: z.string().trim().min(2).max(160),
  tenantSlug: z.string().trim().toLowerCase()
    .min(3)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
});

export const loginRequestSchema = z.object({
  email: normalizedEmailSchema,
  password: z.string().min(1).max(256),
  tenantId: z.string().uuid()
});

export const authUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  tenantId: z.string().uuid(),
  tenantName: z.string().min(1),
  role: z.enum(["owner", "admin", "developer", "viewer"])
});

export const authSessionResponseSchema = z.object({
  user: authUserSchema,
  csrfToken: z.string().min(32)
});

export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

/** Existing users can be added to a tenant; owner assignment is a separate flow. */
export const inviteMemberRequestSchema = z.object({
  email: normalizedEmailSchema,
  role: z.enum(["admin", "developer", "viewer"])
});

export type InviteMemberRequest = z.infer<typeof inviteMemberRequestSchema>;

export const changeMemberRoleRequestSchema = z.object({
  role: z.enum(["admin", "developer", "viewer"])
});

export type ChangeMemberRoleRequest = z.infer<typeof changeMemberRoleRequestSchema>;
