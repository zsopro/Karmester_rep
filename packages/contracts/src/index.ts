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

const workflowStageInputSchema = z.object({
  key: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(160),
  sequence: z.number().int().min(1).max(10_000),
  requiredGate: z.boolean().default(false)
});

const workflowTaskInputSchema = z.object({
  key: z.string().trim().min(1).max(120),
  stageKey: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(240),
  description: z.string().max(20_000).default(""),
  priority: z.number().int().min(0).max(10_000).default(100),
  maxAttempts: z.number().int().min(1).max(10).default(3),
  timeoutSeconds: z.number().int().min(1).max(86_400).default(900),
  budget: z.record(z.unknown()).default({}),
  input: z.record(z.unknown()).default({})
});

const workflowDependencyInputSchema = z.object({
  taskKey: z.string().trim().min(1).max(120),
  prerequisiteTaskKey: z.string().trim().min(1).max(120),
  condition: z.enum(["success", "completion"]).default("success"),
  kind: z.enum(["hard", "soft", "informational"]).default("hard"),
  assumptionNote: z.string().trim().max(4_000).optional()
}).superRefine((value, context) => {
  if (value.kind === "soft" && !value.assumptionNote) {
    context.addIssue({ code: "custom", path: ["assumptionNote"], message: "Soft dependencies require an explicit assumption note." });
  }
  if (value.kind !== "soft" && value.assumptionNote) {
    context.addIssue({ code: "custom", path: ["assumptionNote"], message: "Assumption notes are only valid for soft dependencies." });
  }
});

export const createWorkflowRequestSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(160),
  stages: z.array(workflowStageInputSchema).min(1).max(100),
  tasks: z.array(workflowTaskInputSchema).min(1).max(500),
  dependencies: z.array(workflowDependencyInputSchema).max(2_000).default([])
}).superRefine((value, context) => {
  const stageKeys = new Set<string>();
  for (const [index, stage] of value.stages.entries()) {
    if (stageKeys.has(stage.key)) {
      context.addIssue({ code: "custom", path: ["stages", index, "key"], message: "Duplicate stage key." });
    }
    stageKeys.add(stage.key);
  }

  const taskKeys = new Set<string>();
  for (const [index, task] of value.tasks.entries()) {
    if (taskKeys.has(task.key)) {
      context.addIssue({ code: "custom", path: ["tasks", index, "key"], message: "Duplicate task key." });
    }
    taskKeys.add(task.key);
    if (!stageKeys.has(task.stageKey)) {
      context.addIssue({ code: "custom", path: ["tasks", index, "stageKey"], message: "Unknown stage key." });
    }
  }

  for (const [index, dependency] of value.dependencies.entries()) {
    if (!taskKeys.has(dependency.taskKey) || !taskKeys.has(dependency.prerequisiteTaskKey)) {
      context.addIssue({ code: "custom", path: ["dependencies", index], message: "Dependency references an unknown task." });
    }
  }
});

export const resolveApprovalGateRequestSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  note: z.string().max(5_000).optional()
});

export type CreateWorkflowRequest = z.infer<typeof createWorkflowRequestSchema>;

export const createRepositoryBindingRequestSchema = z.object({
  provider: z.literal("github"),
  repositoryOwner: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9_.-]+$/),
  repositoryName: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9_.-]+$/),
  defaultBranch: z.string().trim().min(1).max(255),
  activeBranch: z.string().trim().min(1).max(255),
  accessMode: z.enum(["read", "write"]).default("read"),
  credentialRef: z.string().trim().min(1).max(160).optional(),
  protectedBranches: z.array(z.string().min(1).max(255)).max(50).default(["main", "master"]),
  allowedBranchPrefixes: z.array(z.string().min(1).max(100)).max(50).default(["feature/"])
});

export const createRepositoryBranchRequestSchema = z.object({
  branch: z.string().trim().min(1).max(255),
  fromBranch: z.string().trim().min(1).max(255)
});

export const repositoryCommitRequestSchema = z.object({
  branch: z.string().trim().min(1).max(255),
  message: z.string().trim().min(1).max(500),
  files: z.array(z.object({
    path: z.string().min(1).max(512),
    content: z.string().max(5 * 1024 * 1024)
  })).min(1).max(100)
});

export const createCredentialRequestSchema = z.object({
  provider: z.enum(["github", "openai", "anthropic", "google", "custom"]),
  displayName: z.string().trim().min(1).max(160),
  secret: z.string().min(1).max(20_000),
  expiresAt: z.string().datetime().optional()
});

export const rotateCredentialRequestSchema = z.object({
  secret: z.string().min(1).max(20_000)
});

export const createAgentProfileRequestSchema = z.object({
  profileKey: z.string().trim().min(2).max(100).regex(/^[a-z][a-z0-9-]+$/),
  name: z.string().trim().min(1).max(160),
  description: z.string().max(5_000).default(""),
  capabilities: z.array(z.string().trim().min(1).max(100)).max(100).default([]),
  allowedTools: z.array(z.string().trim().min(1).max(120)).max(200).default([]),
  permissionScopes: z.array(z.string().trim().min(1).max(160)).max(200).default([]),
  allowedProviders: z.array(z.string().trim().min(1).max(100)).max(50).default([]),
  contextBudgetTokens: z.number().int().min(1_000).max(500_000).default(32_000),
  outputTokens: z.number().int().min(128).max(64_000).default(4_000),
  maxEstimatedCostMicros: z.number().int().min(0).optional(),
  maxParallelTasks: z.number().int().min(1).max(100).default(1),
  requireStructuredOutput: z.boolean().default(false),
  allowSideEffects: z.boolean().default(false),
  enabled: z.boolean().default(true)
});

export const updateAgentProfileRequestSchema = createAgentProfileRequestSchema.partial().omit({
  profileKey: true
});

/** An explicit profile assignment creates one durable queued agent attempt. */
export const createAgentRunRequestSchema = z.object({
  agentProfileId: z.string().uuid()
});
export type CreateAgentRunRequest = z.infer<typeof createAgentRunRequestSchema>;

