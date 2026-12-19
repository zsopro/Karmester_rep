import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import {
  auditEvents,
  conversations,
  executionStates,
  knowledgeItems,
  projectSources,
  projects,
  sessionStates,
  specificationVersions,
  type DatabaseRuntime
} from "@karmester/database";
import {
  createProjectRequestSchema,
  createProjectSourceRequestSchema,
  createKnowledgeItemRequestSchema,
  knowledgeDecisionRequestSchema,
  createSpecificationRequestSchema,
  updateFocusStateRequestSchema,
  createConversationRequestSchema,
  updateConversationRequestSchema
} from "@karmester/contracts";
import { createAuthenticate, hasValidCsrf } from "../auth/guards.js";
import { requirePermission } from "../auth/policy.js";
import "../auth/context.js";

interface ProjectPluginOptions {
  database: DatabaseRuntime;
  secureCookies: boolean;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505";
}

/** Stable key ordering makes a specification checksum independent of input key order. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalJson(record[key])}`
    ).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function csrfFailure(reply: import("fastify").FastifyReply) {
  return reply.code(403).send({ error: "csrf_validation_failed" });
}

export const projectRoutes: FastifyPluginAsync<ProjectPluginOptions> = async (app, options) => {
  app.decorateRequest("auth", null);
  const authenticate = createAuthenticate(options.database, options.secureCookies);

  app.get("/", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });

    return options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(projects).where(eq(projects.tenantId, auth.tenantId)).orderBy(desc(projects.updatedAt))
    );
  });

  app.post("/", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = createProjectRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });

    const projectId = randomUUID();
    try {
      const created = await options.database.withTenantScope(auth.tenantId, async (db) => {
        const [project] = await db.insert(projects).values({
          id: projectId,
          tenantId: auth.tenantId,
          name: parsed.data.name,
          slug: parsed.data.slug,
          description: parsed.data.description,
          createdBy: auth.userId
        }).returning();

        await db.insert(executionStates).values({
          tenantId: auth.tenantId,
          projectId,
          version: 1,
          status: "initialized",
          content: {
            projectId,
            version: 1,
            requirements: [],
            stages: [],
            openRisks: [],
            lastVerifiedCommit: null
          },
          updatedBy: auth.userId
        });

        await db.insert(auditEvents).values({
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          action: "project.created",
          targetType: "project",
          targetId: projectId
        });
        return project;
      });

      return reply.code(201).send(created);
    } catch (error) {
      if (isUniqueViolation(error)) return reply.code(409).send({ error: "project_slug_already_exists" });
      throw error;
    }
  });

  app.get<{ Params: { projectId: string } }>("/:projectId", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [project] = await db.select().from(projects).where(and(
        eq(projects.id, request.params.projectId),
        eq(projects.tenantId, auth.tenantId)
      )).limit(1);
      if (!project) return null;

      const [approvedSpecification] = await db.select().from(specificationVersions).where(and(
        eq(specificationVersions.projectId, project.id),
        eq(specificationVersions.status, "approved")
      )).orderBy(desc(specificationVersions.version)).limit(1);

      const [executionState] = await db.select().from(executionStates).where(
        eq(executionStates.projectId, project.id)
      ).orderBy(desc(executionStates.version)).limit(1);

      return { project, approvedSpecification: approvedSpecification ?? null, executionState: executionState ?? null };
    });

    if (!result) return reply.code(404).send({ error: "project_not_found" });
    return result;
  });

  app.post<{ Params: { projectId: string } }>("/:projectId/sources", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = createProjectSourceRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });

    const contentHash = createHash("sha256").update(parsed.data.content, "utf8").digest("hex");
    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [project] = await db.select({ id: projects.id }).from(projects).where(
        eq(projects.id, request.params.projectId)
      ).limit(1);
      if (!project) return null;

      const [source] = await db.insert(projectSources).values({
        tenantId: auth.tenantId,
        projectId: project.id,
        sourceType: parsed.data.sourceType,
        title: parsed.data.title,
        content: parsed.data.content,
        sourceUri: parsed.data.sourceUri,
        externalId: parsed.data.externalId,
        contentHash,
        createdBy: auth.userId
      }).returning();
      if (!source) return { error: "source_create_failed" as const };

      await db.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "project.source.created",
        targetType: "source",
        targetId: source.id,
        metadata: { projectId: project.id, sourceType: source.sourceType }
      });
      return source;
    });

    if (!result) return reply.code(404).send({ error: "project_not_found" });
    if ("error" in result) return reply.code(500).send({ error: result.error });
    return reply.code(201).send(result);
  });

  app.get<{ Params: { projectId: string } }>("/:projectId/sources", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });

    return options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(projectSources).where(and(
        eq(projectSources.tenantId, auth.tenantId),
        eq(projectSources.projectId, request.params.projectId)
      )).orderBy(desc(projectSources.capturedAt))
    );
  });

  app.post<{ Params: { projectId: string } }>("/:projectId/knowledge", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = createKnowledgeItemRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [project] = await db.select({ id: projects.id }).from(projects).where(
        eq(projects.id, request.params.projectId)
      ).limit(1);
      if (!project) return { kind: "project_missing" as const };

      if (parsed.data.sourceId) {
        const [source] = await db.select({ id: projectSources.id }).from(projectSources).where(and(
          eq(projectSources.id, parsed.data.sourceId),
          eq(projectSources.projectId, project.id)
        )).limit(1);
        if (!source) return { kind: "source_missing" as const };
      }

      const [item] = await db.insert(knowledgeItems).values({
        tenantId: auth.tenantId,
        projectId: project.id,
        sourceId: parsed.data.sourceId,
        kind: parsed.data.kind,
        title: parsed.data.title,
        content: parsed.data.content,
        sourceExcerpt: parsed.data.sourceExcerpt,
        confidence: parsed.data.confidence,
        createdBy: auth.userId,
        status: "proposed"
      }).returning();
      if (!item) return { kind: "create_failed" as const };

      await db.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "project.knowledge.proposed",
        targetType: "knowledge_item",
        targetId: item.id,
        metadata: { kind: item.kind, sourceId: item.sourceId }
      });
      return { kind: "created" as const, item };
    });

    if (result.kind === "project_missing") return reply.code(404).send({ error: "project_not_found" });
    if (result.kind === "source_missing") return reply.code(400).send({ error: "source_not_in_project" });
    if (result.kind === "create_failed") return reply.code(500).send({ error: "knowledge_create_failed" });
    return reply.code(201).send(result.item);
  });

  app.get<{ Params: { projectId: string } }>("/:projectId/knowledge", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });

    return options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(knowledgeItems).where(and(
        eq(knowledgeItems.tenantId, auth.tenantId),
        eq(knowledgeItems.projectId, request.params.projectId)
      )).orderBy(desc(knowledgeItems.createdAt))
    );
  });

  app.post<{ Params: { projectId: string; itemId: string } }>("/:projectId/knowledge/:itemId/decision", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId) || !isUuid(request.params.itemId)) {
      return reply.code(400).send({ error: "invalid_identifier" });
    }
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = knowledgeDecisionRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [item] = await db.update(knowledgeItems).set({
        status: parsed.data.status,
        approvedBy: parsed.data.status === "accepted" ? auth.userId : null,
        approvedAt: parsed.data.status === "accepted" ? new Date() : null,
        updatedAt: new Date()
      }).where(and(
        eq(knowledgeItems.id, request.params.itemId),
        eq(knowledgeItems.projectId, request.params.projectId)
      )).returning();

      if (!item) return null;
      await db.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "project.knowledge.decided",
        targetType: "knowledge_item",
        targetId: item.id,
        metadata: { status: item.status }
      });
      return item;
    });

    if (!result) return reply.code(404).send({ error: "knowledge_item_not_found" });
    return result;
  });

  app.post<{ Params: { projectId: string } }>("/:projectId/specifications", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = createSpecificationRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });

    const checksum = createHash("sha256").update(canonicalJson(parsed.data.content)).digest("hex");
    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, request.params.projectId)).for("update").limit(1);
      if (!project) return null;

      const [latest] = await db.select({ version: specificationVersions.version })
        .from(specificationVersions)
        .where(eq(specificationVersions.projectId, request.params.projectId))
        .orderBy(desc(specificationVersions.version))
        .limit(1);

      const [created] = await db.insert(specificationVersions).values({
        tenantId: auth.tenantId,
        projectId: request.params.projectId,
        version: (latest?.version ?? 0) + 1,
        status: "draft",
        content: parsed.data.content,
        checksum,
        createdBy: auth.userId
      }).returning();
      if (!created) return { error: "specification_create_failed" as const };

      await db.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "project.specification.draft_created",
        targetType: "specification",
        targetId: created.id,
        metadata: { version: created.version, checksum }
      });
      return created;
    });

    if (!result) return reply.code(404).send({ error: "project_not_found" });
    if ("error" in result) return reply.code(500).send({ error: result.error });
    return reply.code(201).send(result);
  });

  app.get<{ Params: { projectId: string } }>("/:projectId/specifications", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });

    return options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(specificationVersions).where(and(
        eq(specificationVersions.tenantId, auth.tenantId),
        eq(specificationVersions.projectId, request.params.projectId)
      )).orderBy(desc(specificationVersions.version))
    );
  });

  app.post<{ Params: { projectId: string; version: string } }>("/:projectId/specifications/:version/approve", {
    preHandler: [authenticate, requirePermission("specification:approve")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const version = Number(request.params.version);
    if (!Number.isSafeInteger(version) || version < 1) return reply.code(400).send({ error: "invalid_version" });

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, request.params.projectId)).for("update").limit(1);
      if (!project) return "project_missing" as const;

      const [target] = await db.select().from(specificationVersions).where(and(
        eq(specificationVersions.projectId, request.params.projectId),
        eq(specificationVersions.version, version)
      )).limit(1);

      if (!target) return "version_missing" as const;
      if (target.status !== "draft") return "not_draft" as const;

      await db.update(specificationVersions).set({ status: "superseded" }).where(and(
        eq(specificationVersions.projectId, request.params.projectId),
        eq(specificationVersions.status, "approved")
      ));
      const [approved] = await db.update(specificationVersions).set({
        status: "approved",
        approvedBy: auth.userId,
        approvedAt: new Date()
      }).where(eq(specificationVersions.id, target.id)).returning();
      if (!approved) return "approval_failed" as const;

      await db.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "project.specification.approved",
        targetType: "specification",
        targetId: approved.id,
        metadata: { version: approved.version, checksum: approved.checksum }
      });
      return "approved" as const;
    });

    if (result === "project_missing") return reply.code(404).send({ error: "project_not_found" });
    if (result === "version_missing") return reply.code(404).send({ error: "specification_not_found" });
    if (result === "not_draft") return reply.code(409).send({ error: "specification_not_draft" });
    if (result === "approval_failed") return reply.code(500).send({ error: "specification_approval_failed" });
    return reply.code(204).send();
  });


  app.post<{ Params: { projectId: string } }>("/:projectId/conversations", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = createConversationRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [project] = await db.select({ id: projects.id }).from(projects).where(
        eq(projects.id, request.params.projectId)
      ).limit(1);
      if (!project) return { error: "project_missing" as const };

      if (parsed.data.sourceId) {
        const [source] = await db.select({ id: projectSources.id }).from(projectSources).where(and(
          eq(projectSources.id, parsed.data.sourceId),
          eq(projectSources.projectId, project.id)
        )).limit(1);
        if (!source) return { error: "source_missing" as const };
      }

      const [conversation] = await db.insert(conversations).values({
        tenantId: auth.tenantId,
        projectId: project.id,
        sourceId: parsed.data.sourceId,
        title: parsed.data.title,
        status: "active"
      }).returning();
      if (!conversation) return { error: "conversation_create_failed" as const };

      await db.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "project.conversation.created",
        targetType: "conversation",
        targetId: conversation.id
      });
      return { conversation };
    });

    if ("error" in result && result.error === "project_missing") {
      return reply.code(404).send({ error: "project_not_found" });
    }
    if ("error" in result && result.error === "source_missing") {
      return reply.code(400).send({ error: "source_not_in_project" });
    }
    if ("error" in result) return reply.code(500).send({ error: result.error });
    return reply.code(201).send(result.conversation);
  });

  app.get<{ Params: { projectId: string } }>("/:projectId/conversations", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });

    return options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(conversations).where(and(
        eq(conversations.tenantId, auth.tenantId),
        eq(conversations.projectId, request.params.projectId)
      )).orderBy(desc(conversations.startedAt))
    );
  });

  app.patch<{ Params: { projectId: string; conversationId: string } }>(
    "/:projectId/conversations/:conversationId",
    { preHandler: [authenticate, requirePermission("project:write")] },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.code(401).send({ error: "unauthorized" });
      if (!isUuid(request.params.projectId) || !isUuid(request.params.conversationId)) {
        return reply.code(400).send({ error: "invalid_identifier" });
      }
      if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

      const parsed = updateConversationRequestSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });

      const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
        const [conversation] = await db.update(conversations).set({
          status: parsed.data.status,
          endedAt: parsed.data.status === "closed" ? new Date() : null
        }).where(and(
          eq(conversations.id, request.params.conversationId),
          eq(conversations.projectId, request.params.projectId)
        )).returning();

        if (!conversation) return null;
        await db.insert(auditEvents).values({
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          action: "project.conversation.status_changed",
          targetType: "conversation",
          targetId: conversation.id,
          metadata: { status: conversation.status }
        });
        return conversation;
      });

      if (!result) return reply.code(404).send({ error: "conversation_not_found" });
      return result;
    }
  );

  app.get<{ Params: { projectId: string } }>("/:projectId/focus", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });

    const [state] = await options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(sessionStates).where(and(
        eq(sessionStates.projectId, request.params.projectId),
        eq(sessionStates.userId, auth.userId)
      )).orderBy(desc(sessionStates.lastActivityAt)).limit(1)
    );
    return state ?? null;
  });

  app.put<{ Params: { projectId: string } }>("/:projectId/focus", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = updateFocusStateRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [project] = await db.select({ id: projects.id }).from(projects).where(
        eq(projects.id, request.params.projectId)
      ).limit(1);
      if (!project) return null;

      if (parsed.data.conversationId) {
        const [conversation] = await db.select({ id: conversations.id }).from(conversations).where(and(
          eq(conversations.id, parsed.data.conversationId),
          eq(conversations.projectId, project.id)
        )).limit(1);
        if (!conversation) return { error: "conversation_not_in_project" as const };
      }

      const [existing] = await db.select().from(sessionStates).where(and(
        eq(sessionStates.projectId, project.id),
        eq(sessionStates.userId, auth.userId)
      )).orderBy(desc(sessionStates.lastActivityAt)).limit(1);

      const now = new Date();
      const values = {
        focusStatus: parsed.data.status,
        currentTopic: parsed.data.currentTopic,
        conversationId: parsed.data.conversationId,
        parkedAt: parsed.data.status === "parked" ? now : null,
        resumedAt: parsed.data.status === "active" ? now : existing?.resumedAt ?? null,
        lastActivityAt: now
      };

      const [state] = await db.insert(sessionStates).values({
        tenantId: auth.tenantId,
        projectId: project.id,
        userId: auth.userId,
        ...values
      }).onConflictDoUpdate({
        target: [sessionStates.tenantId, sessionStates.projectId, sessionStates.userId],
        set: values
      }).returning();
      return state;
    });

    if (!result) return reply.code(404).send({ error: "project_not_found" });
    if ("error" in result) return reply.code(400).send({ error: result.error });
    return result;
  });
};
