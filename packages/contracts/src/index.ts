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

export const createProjectRequestSchema = z.object({
  name: z.string().trim().min(2).max(160),
  slug: z.string().trim().toLowerCase().min(3).max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description: z.string().max(10_000).default("")
});

export const createProjectSourceRequestSchema = z.object({
  sourceType: z.enum(["conversation", "file", "manual", "repository", "external"]),
  title: z.string().trim().min(1).max(240),
  content: z.string().max(2_000_000).default(""),
  sourceUri: z.string().url().max(2_000).optional(),
  externalId: z.string().max(255).optional()
});

export const createKnowledgeItemRequestSchema = z.object({
  kind: z.enum(["idea", "decision", "requirement", "risk"]),
  title: z.string().trim().min(1).max(240),
  content: z.string().trim().min(1).max(100_000),
  sourceId: z.string().uuid().optional(),
  sourceExcerpt: z.string().max(10_000).optional(),
  confidence: z.number().min(0).max(1).optional()
});

export const knowledgeDecisionRequestSchema = z.object({
  status: z.enum(["accepted", "rejected", "deferred"])
});

export const createSpecificationRequestSchema = z.object({
  content: z.record(z.unknown())
});

export const updateFocusStateRequestSchema = z.object({
  status: z.enum(["active", "parked", "closed"]),
  currentTopic: z.string().trim().max(240).optional(),
  conversationId: z.string().uuid().optional()
});

export type CreateProjectRequest = z.infer<typeof createProjectRequestSchema>;
export type CreateProjectSourceRequest = z.infer<typeof createProjectSourceRequestSchema>;
export type CreateKnowledgeItemRequest = z.infer<typeof createKnowledgeItemRequestSchema>;

export const createConversationRequestSchema = z.object({
  title: z.string().trim().min(1).max(240),
  sourceId: z.string().uuid().optional()
});

export const updateConversationRequestSchema = z.object({
  status: z.enum(["active", "parked", "closed"])
});
