import {
  jsonb, pgEnum, pgTable, timestamp, uniqueIndex, index, uuid, varchar,
  text, integer, real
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
