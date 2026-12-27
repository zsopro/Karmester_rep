import { sql } from "drizzle-orm";
import {
  jsonb, pgEnum, pgTable, timestamp, uniqueIndex, index, uuid, varchar,
  text, integer, real, boolean, bigint
} from "drizzle-orm/pg-core";

export const membershipRole = pgEnum("membership_role", ["owner", "admin", "developer", "viewer"]);
export const projectStatus = pgEnum("project_status", ["active", "archived"]);
export const sourceType = pgEnum("source_type", ["conversation", "file", "manual", "repository", "external"]);
export const knowledgeKind = pgEnum("knowledge_kind", ["idea", "decision", "requirement", "risk"]);
export const knowledgeStatus = pgEnum("knowledge_status", ["proposed", "accepted", "rejected", "deferred"]);
export const conversationStatus = pgEnum("conversation_status", ["active", "parked", "closed"]);
export const specificationStatus = pgEnum("specification_status", ["draft", "approved", "superseded"]);

export const tenants = pgTable("tenants", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  slug: varchar("slug", { length: 80 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [uniqueIndex("tenants_slug_unique").on(t.slug)]);

/** User accounts are global identities; tenant access exists only via memberships. */
export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 320 }).notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [uniqueIndex("users_email_unique").on(t.email)]);

export const memberships = pgTable("memberships", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: membershipRole("role").notNull().default("viewer"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [
  uniqueIndex("memberships_tenant_user_unique").on(t.tenantId, t.userId),
  index("memberships_user_idx").on(t.userId)
]);

/** Session tokens are persisted only as hashes; lookup precedes tenant resolution. */
export const sessions = pgTable("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  csrfTokenHash: varchar("csrf_token_hash", { length: 64 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [
  uniqueIndex("sessions_token_hash_unique").on(t.tokenHash),
  index("sessions_user_tenant_idx").on(t.userId, t.tenantId)
]);

export const auditEvents = pgTable("audit_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  action: varchar("action", { length: 120 }).notNull(),
  targetType: varchar("target_type", { length: 80 }),
  targetId: varchar("target_id", { length: 160 }),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [index("audit_events_tenant_created_idx").on(t.tenantId, t.createdAt)]);

export const projects = pgTable("projects", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 160 }).notNull(),
  slug: varchar("slug", { length: 100 }).notNull(),
  description: text("description").notNull().default(""),
  status: projectStatus("status").notNull().default("active"),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [
  uniqueIndex("projects_tenant_slug_unique").on(t.tenantId, t.slug),
  index("projects_tenant_created_idx").on(t.tenantId, t.createdAt)
]);

export const repositoryBindings = pgTable("repository_bindings", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  provider: varchar("provider", { length: 40 }).notNull(),
  repositoryOwner: varchar("repository_owner", { length: 100 }).notNull(),
  repositoryName: varchar("repository_name", { length: 100 }).notNull(),
  defaultBranch: varchar("default_branch", { length: 255 }).notNull().default("main"),
  activeBranch: varchar("active_branch", { length: 255 }).notNull().default("main"),
  protectedBranches: jsonb("protected_branches").$type<string[]>().notNull().default(["main", "master"]),
  allowedBranchPrefixes: jsonb("allowed_branch_prefixes").$type<string[]>().notNull().default(["feature/"]),
  accessMode: varchar("access_mode", { length: 10 }).notNull().default("read"),
  credentialRef: varchar("credential_ref", { length: 160 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [uniqueIndex("repository_bindings_identity_unique").on(
  t.tenantId, t.projectId, t.provider, t.repositoryOwner, t.repositoryName
)]);

export const projectSources = pgTable("project_sources", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  sourceType: sourceType("source_type").notNull(),
  externalId: varchar("external_id", { length: 255 }),
  title: varchar("title", { length: 240 }).notNull(),
  sourceUri: text("source_uri"),
  content: text("content").notNull().default(""),
  contentHash: varchar("content_hash", { length: 64 }).notNull(),
  capturedAt: timestamp("captured_at", { withTimezone: true }).defaultNow().notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [index("project_sources_project_captured_idx").on(t.tenantId, t.projectId, t.capturedAt)]);

export const conversations = pgTable("conversations", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  sourceId: uuid("source_id").references(() => projectSources.id, { onDelete: "set null" }),
  title: varchar("title", { length: 240 }).notNull(),
  status: conversationStatus("status").notNull().default("active"),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true })
}, (t) => [index("conversations_project_started_idx").on(t.tenantId, t.projectId, t.startedAt)]);

export const sessionStates = pgTable("session_states", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
  focusStatus: conversationStatus("focus_status").notNull().default("active"),
  currentTopic: varchar("current_topic", { length: 240 }),
  parkedAt: timestamp("parked_at", { withTimezone: true }),
  resumedAt: timestamp("resumed_at", { withTimezone: true }),
  lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).defaultNow().notNull(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({})
}, (t) => [
  index("session_states_user_activity_idx").on(t.tenantId, t.userId, t.lastActivityAt),
  uniqueIndex("session_states_user_project_unique").on(t.tenantId, t.projectId, t.userId)
]);

export const knowledgeItems = pgTable("knowledge_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  sourceId: uuid("source_id").references(() => projectSources.id, { onDelete: "set null" }),
  kind: knowledgeKind("kind").notNull(),
  title: varchar("title", { length: 240 }).notNull(),
  content: text("content").notNull(),
  status: knowledgeStatus("status").notNull().default("proposed"),
  confidence: real("confidence"),
  sourceExcerpt: text("source_excerpt"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [index("knowledge_items_project_kind_idx").on(t.tenantId, t.projectId, t.kind, t.status)]);

export const specificationVersions = pgTable("specification_versions", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  status: specificationStatus("status").notNull().default("draft"),
  content: jsonb("content").$type<Record<string, unknown>>().notNull(),
  checksum: varchar("checksum", { length: 64 }).notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  approvedBy: uuid("approved_by").references(() => users.id, { onDelete: "set null" }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [
  uniqueIndex("specification_versions_project_version_unique").on(t.tenantId, t.projectId, t.version),
  index("specification_versions_project_status_idx").on(t.tenantId, t.projectId, t.status)
]);

export const executionStates = pgTable("execution_states", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  status: varchar("status", { length: 40 }).notNull().default("active"),
  content: jsonb("content").$type<Record<string, unknown>>().notNull(),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [uniqueIndex("execution_states_project_version_unique").on(t.tenantId, t.projectId, t.version)]);

export const workflowStatus = pgEnum("workflow_status", [
  "draft", "queued", "running", "paused", "awaiting_approval", "completed", "failed", "cancelled"
]);
export const workflowStageStatus = pgEnum("workflow_stage_status", [
  "pending", "ready", "running", "blocked", "awaiting_approval", "completed", "failed", "cancelled", "skipped"
]);
export const workflowTaskStatus = pgEnum("workflow_task_status", [
  "pending", "ready", "running", "blocked", "awaiting_approval", "completed", "failed", "cancelled", "skipped"
]);
export const dependencyCondition = pgEnum("dependency_condition", ["success", "completion"]);
export const dependencyKind = pgEnum("dependency_kind", ["hard", "soft", "informational"]);
export const discoveryQuestionStatus = pgEnum("discovery_question_status", ["open", "answered", "cancelled"]);
export const readinessCheckStatus = pgEnum("readiness_check_status", ["open", "pass", "not_applicable"]);
export const approvalGateStatus = pgEnum("approval_gate_status", ["pending", "approved", "rejected", "expired", "cancelled"]);
export const outboxStatus = pgEnum("outbox_status", ["pending", "published", "failed"]);

/**
 * A workflow run is an immutable plan snapshot plus mutable execution status.
 * The idempotency key prevents duplicate runs when clients retry requests.
 */
export const workflowRuns = pgTable("workflow_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  planVersion: integer("plan_version").notNull().default(1),
  status: workflowStatus("status").notNull().default("draft"),
  idempotencyKey: varchar("idempotency_key", { length: 160 }).notNull(),
  requestedBy: uuid("requested_by").notNull().references(() => users.id),
  inputSnapshot: jsonb("input_snapshot").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [
  uniqueIndex("workflow_runs_idempotency_unique").on(t.tenantId, t.projectId, t.idempotencyKey),
  index("workflow_runs_project_created_idx").on(t.tenantId, t.projectId, t.createdAt)
]);

export const workflowStages = pgTable("workflow_stages", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  workflowRunId: uuid("workflow_run_id").notNull().references(() => workflowRuns.id, { onDelete: "cascade" }),
  stageKey: varchar("stage_key", { length: 100 }).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  sequence: integer("sequence").notNull(),
  status: workflowStageStatus("status").notNull().default("pending"),
  requiredGate: boolean("required_gate").notNull().default(false),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true })
}, (t) => [
  uniqueIndex("workflow_stages_run_key_unique").on(t.workflowRunId, t.stageKey),
  uniqueIndex("workflow_stages_run_sequence_unique").on(t.workflowRunId, t.sequence)
]);

export const workflowTasks = pgTable("workflow_tasks", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  workflowRunId: uuid("workflow_run_id").notNull().references(() => workflowRuns.id, { onDelete: "cascade" }),
  stageId: uuid("stage_id").notNull().references(() => workflowStages.id, { onDelete: "cascade" }),
  taskKey: varchar("task_key", { length: 120 }).notNull(),
  title: varchar("title", { length: 240 }).notNull(),
  description: text("description").notNull().default(""),
  status: workflowTaskStatus("status").notNull().default("pending"),
  priority: integer("priority").notNull().default(100),
  attemptCount: integer("attempt_count").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(3),
  timeoutSeconds: integer("timeout_seconds").notNull().default(900),
  availableAt: timestamp("available_at", { withTimezone: true }).defaultNow().notNull(),
  budget: jsonb("budget").$type<Record<string, unknown>>().notNull().default({}),
  input: jsonb("input").$type<Record<string, unknown>>().notNull().default({}),
  result: jsonb("result").$type<Record<string, unknown>>(),
  checkpoint: jsonb("checkpoint").$type<Record<string, unknown>>(),
  checkpointUpdatedAt: timestamp("checkpoint_updated_at", { withTimezone: true }),
  blockedReason: text("blocked_reason"),
  leaseOwner: varchar("lease_owner", { length: 160 }),
  leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
  heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true })
}, (t) => [
  uniqueIndex("workflow_tasks_run_key_unique").on(t.workflowRunId, t.taskKey),
  index("workflow_tasks_ready_idx").on(t.tenantId, t.projectId, t.workflowRunId, t.status, t.priority)
]);

export const taskDependencies = pgTable("task_dependencies", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  taskId: uuid("task_id").notNull().references(() => workflowTasks.id, { onDelete: "cascade" }),
  prerequisiteTaskId: uuid("prerequisite_task_id").notNull().references(() => workflowTasks.id, { onDelete: "cascade" }),
  condition: dependencyCondition("condition").notNull().default("success"),
  kind: dependencyKind("kind").notNull().default("hard"),
  assumptionApproved: boolean("assumption_approved").notNull().default(false),
  assumptionNote: text("assumption_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [uniqueIndex("task_dependencies_unique").on(t.taskId, t.prerequisiteTaskId)]);

export const taskAttempts = pgTable("task_attempts", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  taskId: uuid("task_id").notNull().references(() => workflowTasks.id, { onDelete: "cascade" }),
  attemptNumber: integer("attempt_number").notNull(),
  status: workflowTaskStatus("status").notNull(),
  workerId: varchar("worker_id", { length: 160 }),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  errorCode: varchar("error_code", { length: 120 }),
  errorMessage: text("error_message"),
  result: jsonb("result").$type<Record<string, unknown>>()
}, (t) => [uniqueIndex("task_attempts_number_unique").on(t.taskId, t.attemptNumber)]);

export const approvalGates = pgTable("approval_gates", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  workflowRunId: uuid("workflow_run_id").notNull().references(() => workflowRuns.id, { onDelete: "cascade" }),
  stageId: uuid("stage_id").references(() => workflowStages.id, { onDelete: "cascade" }),
  taskId: uuid("task_id").references(() => workflowTasks.id, { onDelete: "cascade" }),
  gateType: varchar("gate_type", { length: 80 }).notNull(),
  status: approvalGateStatus("status").notNull().default("pending"),
  requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "set null" }),
  resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
  resolutionNote: text("resolution_note"),
  requestedAt: timestamp("requested_at", { withTimezone: true }).defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true })
});

export const taskOutbox = pgTable("task_outbox", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  taskId: uuid("task_id").notNull().references(() => workflowTasks.id, { onDelete: "cascade" }),
  eventType: varchar("event_type", { length: 100 }).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 180 }).notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  status: outboxStatus("status").notNull().default("pending"),
  attemptCount: integer("attempt_count").notNull().default(0),
  availableAt: timestamp("available_at", { withTimezone: true }).defaultNow().notNull(),
  leaseOwner: varchar("lease_owner", { length: 160 }),
  leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true })
}, (t) => [
  uniqueIndex("task_outbox_idempotency_unique").on(t.idempotencyKey),
  index("task_outbox_pending_idx").on(t.status, t.createdAt)
]);

export const agentRunStatus = pgEnum("agent_run_status", [
  "queued", "running", "completed", "failed", "cancelled"
]);
export const toolExecutionStatus = pgEnum("tool_execution_status", [
  "completed", "failed", "denied", "timed_out"
]);
export const sandboxRunStatus = pgEnum("sandbox_run_status", [
  "queued", "running", "completed", "failed", "cancelled"
]);

export const agentProfiles = pgTable("agent_profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  profileKey: varchar("profile_key", { length: 100 }).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  description: text("description").notNull().default(""),
  capabilities: jsonb("capabilities").$type<string[]>().notNull().default([]),
  allowedTools: jsonb("allowed_tools").$type<string[]>().notNull().default([]),
  permissionScopes: jsonb("permission_scopes").$type<string[]>().notNull().default([]),
  allowedProviders: jsonb("allowed_providers").$type<string[]>().notNull().default([]),
  contextBudgetTokens: integer("context_budget_tokens").notNull().default(32_000),
  outputTokens: integer("output_tokens").notNull().default(4_000),
  maxEstimatedCostMicros: bigint("max_estimated_cost_micros", { mode: "number" }),
  requireStructuredOutput: boolean("require_structured_output").notNull().default(false),
  allowSideEffects: boolean("allow_side_effects").notNull().default(false),
  maxParallelTasks: integer("max_parallel_tasks").notNull().default(1),
  enabled: boolean("enabled").notNull().default(true),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [
  uniqueIndex("agent_profiles_tenant_key_unique").on(t.tenantId, t.profileKey),
  index("agent_profiles_tenant_enabled_idx").on(t.tenantId, t.enabled)
]);

export const agentRuns = pgTable("agent_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  workflowRunId: uuid("workflow_run_id").notNull().references(() => workflowRuns.id, { onDelete: "cascade" }),
  taskId: uuid("task_id").notNull().references(() => workflowTasks.id, { onDelete: "cascade" }),
  agentProfileId: uuid("agent_profile_id").notNull().references(() => agentProfiles.id),
  attemptNumber: integer("attempt_number").notNull(),
  providerId: varchar("provider_id", { length: 100 }),
  modelId: varchar("model_id", { length: 160 }),
  status: agentRunStatus("status").notNull().default("queued"),
  contextHash: varchar("context_hash", { length: 64 }),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  estimatedCostMicros: bigint("estimated_cost_micros", { mode: "number" }).notNull().default(0),
  outputSummary: text("output_summary"),
  errorCode: varchar("error_code", { length: 120 }),
  workerId: varchar("worker_id", { length: 160 }),
  leaseToken: uuid("lease_token"),
  leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
  heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
  retryable: boolean("retryable").notNull().default(false),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [
  uniqueIndex("agent_runs_task_attempt_unique").on(t.taskId, t.attemptNumber),
  index("agent_runs_project_created_idx").on(t.tenantId, t.projectId, t.createdAt),
  index("agent_runs_claimable_idx").on(t.createdAt).where(sql`${t.status} = 'queued'`),
  index("agent_runs_expired_lease_idx").on(t.leaseExpiresAt).where(sql`${t.status} = 'running'`)
]);

export const toolExecutions = pgTable("tool_executions", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  agentRunId: uuid("agent_run_id").notNull().references(() => agentRuns.id, { onDelete: "cascade" }),
  taskId: uuid("task_id").notNull().references(() => workflowTasks.id, { onDelete: "cascade" }),
  toolName: varchar("tool_name", { length: 120 }).notNull(),
  permissionScope: varchar("permission_scope", { length: 160 }).notNull(),
  inputHash: varchar("input_hash", { length: 64 }).notNull(),
  outputHash: varchar("output_hash", { length: 64 }),
  status: toolExecutionStatus("status").notNull(),
  errorCode: varchar("error_code", { length: 120 }),
  durationMs: integer("duration_ms").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [
  index("tool_executions_agent_run_idx").on(t.tenantId, t.agentRunId, t.createdAt)
]);

/**
 * Encrypted credential material only. Plaintext secrets are never persisted,
 * returned from list APIs, attached to agent context, or included in audit data.
 */
export const credentials = pgTable("credentials", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  provider: varchar("provider", { length: 100 }).notNull(),
  displayName: varchar("display_name", { length: 160 }).notNull(),
  encryptedSecret: text("encrypted_secret").notNull(),
  iv: varchar("iv", { length: 32 }).notNull(),
  authTag: varchar("auth_tag", { length: 32 }).notNull(),
  keyVersion: integer("key_version").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [
  index("credentials_tenant_provider_idx").on(t.tenantId, t.provider, t.createdAt)
]);

export const sandboxRuns = pgTable("sandbox_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  taskId: uuid("task_id").notNull().references(() => workflowTasks.id, { onDelete: "cascade" }),
  agentRunId: uuid("agent_run_id").references(() => agentRuns.id, { onDelete: "set null" }),
  imageDigest: varchar("image_digest", { length: 255 }).notNull(),
  command: jsonb("command").$type<string[]>().notNull(),
  status: sandboxRunStatus("status").notNull().default("queued"),
  exitCode: integer("exit_code"),
  outputRef: varchar("output_ref", { length: 512 }),
  errorCode: varchar("error_code", { length: 120 }),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  durationMs: integer("duration_ms"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [index("sandbox_runs_task_idx").on(t.tenantId, t.taskId, t.createdAt)]);

export const discoveryQuestions = pgTable("discovery_questions", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  questionKey: varchar("question_key", { length: 120 }).notNull(),
  prompt: text("prompt").notNull(),
  rationale: text("rationale").notNull(),
  options: jsonb("options").$type<Array<{ id: string; label: string; description?: string }>>().notNull().default([]),
  affectedTaskIds: jsonb("affected_task_ids").$type<string[]>().notNull().default([]),
  source: jsonb("source").$type<Record<string, unknown>>().notNull(),
  status: discoveryQuestionStatus("status").notNull().default("open"),
  answerOptionId: varchar("answer_option_id", { length: 120 }),
  answeredBy: uuid("answered_by").references(() => users.id, { onDelete: "set null" }),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [
  uniqueIndex("discovery_questions_project_key_unique").on(t.tenantId, t.projectId, t.questionKey),
  index("discovery_questions_open_idx").on(t.tenantId, t.projectId, t.status, t.createdAt)
]);

export const discoveryDecisions = pgTable("discovery_decisions", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  questionId: uuid("question_id").notNull().references(() => discoveryQuestions.id, { onDelete: "cascade" }),
  optionId: varchar("option_id", { length: 120 }).notNull(),
  decidedBy: uuid("decided_by").notNull().references(() => users.id),
  authority: varchar("authority", { length: 20 }).notNull().default("HUMAN"),
  decisionNote: text("decision_note").notNull().default(""),
  decidedAt: timestamp("decided_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [
  uniqueIndex("discovery_decisions_question_unique").on(t.questionId),
  index("discovery_decisions_project_idx").on(t.tenantId, t.projectId, t.decidedAt)
]);

export const readinessCheckRecords = pgTable("readiness_check_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  checkKey: varchar("check_key", { length: 120 }).notNull(),
  title: varchar("title", { length: 240 }).notNull(),
  severity: varchar("severity", { length: 20 }).notNull(),
  status: readinessCheckStatus("status").notNull().default("open"),
  verifiedBy: varchar("verified_by", { length: 20 }),
  evidenceRef: text("evidence_ref"),
  rationale: text("rationale"),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
}, (t) => [
  uniqueIndex("readiness_checks_project_key_unique").on(t.tenantId, t.projectId, t.checkKey),
  index("readiness_checks_project_idx").on(t.tenantId, t.projectId, t.severity, t.status)
]);
