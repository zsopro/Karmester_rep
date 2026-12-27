import { and, desc, eq, inArray } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import {
  auditEvents, discoveryDecisions, discoveryQuestions, projects, readinessCheckRecords,
  workflowTasks, type DatabaseRuntime
} from "@karmester/database";
import {
  evaluateReadinessGate, resolveDiscoveryQuestion, validateDiscoveryQuestion,
  type DiscoveryQuestion, type DiscoverySource, type ReadinessCheck
} from "@karmester/planning";
import { createAuthenticate, hasValidCsrf } from "../auth/guards.js";
import { requirePermission } from "../auth/policy.js";
import { refreshTasksAfterQuestionResolution } from "../workflows/engine.js";
import "../auth/context.js";

interface DiscoveryRoutesOptions { database: DatabaseRuntime; secureCookies: boolean; }
function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function csrfFailure(reply: import("fastify").FastifyReply) {
  return reply.code(403).send({ error: "csrf_validation_failed" });
}
function toReadinessCheck(row: typeof readinessCheckRecords.$inferSelect): ReadinessCheck {
  return {
    id: row.checkKey, title: row.title,
    severity: row.severity.toUpperCase() as ReadinessCheck["severity"],
    status: row.status.toUpperCase() as ReadinessCheck["status"],
    verifiedBy: row.verifiedBy?.toUpperCase() as ReadinessCheck["verifiedBy"],
    evidenceRef: row.evidenceRef ?? undefined,
    rationale: row.rationale ?? undefined
  };
}

export const discoveryRoutes: FastifyPluginAsync<DiscoveryRoutesOptions> = async (app, options) => {
  app.decorateRequest("auth", null);
  const authenticate = createAuthenticate(options.database, options.secureCookies);

  app.get<{ Params: { projectId: string } }>("/projects/:projectId/discovery/questions", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });
    return options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(discoveryQuestions).where(and(
        eq(discoveryQuestions.tenantId, auth.tenantId),
        eq(discoveryQuestions.projectId, request.params.projectId)
      )).orderBy(desc(discoveryQuestions.createdAt))
    );
  });

  app.post<{ Params: { projectId: string } }>("/projects/:projectId/discovery/questions", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);
    const body = request.body as Record<string, unknown> | null;
    if (!body || typeof body.questionKey !== "string" || typeof body.prompt !== "string" ||
      typeof body.rationale !== "string" || !Array.isArray(body.options) ||
      !Array.isArray(body.affectedTaskIds) || typeof body.source !== "object" || body.source === null) {
      return reply.code(400).send({ error: "invalid_discovery_question" });
    }
    const source = body.source as Record<string, unknown>;
    if (!["conversation", "file", "manual", "repository", "voice"].includes(String(source.kind)) ||
      typeof source.sourceId !== "string" || typeof source.capturedAt !== "string" ||
      (source.locator !== undefined && typeof source.locator !== "string") ||
      !body.options.every((option) => typeof option === "object" && option !== null &&
        typeof (option as Record<string, unknown>).id === "string" &&
        typeof (option as Record<string, unknown>).label === "string") ||
      !body.affectedTaskIds.every((taskId) => typeof taskId === "string" && isUuid(taskId))) {
      return reply.code(400).send({ error: "invalid_discovery_question_source_or_options" });
    }
    const draft: DiscoveryQuestion = {
      id: body.questionKey,
      prompt: body.prompt,
      rationale: body.rationale,
      options: body.options as DiscoveryQuestion["options"],
      affectedTaskIds: body.affectedTaskIds as string[],
      source: source as unknown as DiscoverySource,
      status: "OPEN"
    };
    const validation = validateDiscoveryQuestion(draft);
    if (!validation.valid) return reply.code(400).send({ error: "discovery_validation_failed", details: validation.errors });

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [project] = await db.select({ id: projects.id }).from(projects)
        .where(eq(projects.id, request.params.projectId)).limit(1);
      if (!project) return { kind: "project_missing" as const };
      const affected = draft.affectedTaskIds.length
        ? await db.select({ id: workflowTasks.id }).from(workflowTasks).where(and(
          eq(workflowTasks.projectId, project.id),
          eq(workflowTasks.tenantId, auth.tenantId),
          inArray(workflowTasks.id, draft.affectedTaskIds)
        ))
        : [];
      if (affected.length !== draft.affectedTaskIds.length) return { kind: "task_reference_invalid" as const };
      const [created] = await db.insert(discoveryQuestions).values({
        tenantId: auth.tenantId, projectId: project.id, questionKey: draft.id,
        prompt: draft.prompt, rationale: draft.rationale, options: [...draft.options],
        affectedTaskIds: [...draft.affectedTaskIds], source: draft.source as unknown as Record<string, unknown>,
        createdBy: auth.userId
      }).returning();
      if (!created) return { kind: "create_failed" as const };
      if (draft.affectedTaskIds.length > 0) {
        await db.update(workflowTasks).set({
          status: "blocked",
          blockedReason: `QUESTION:${created.id}`,
          updatedAt: new Date()
        }).where(and(
          eq(workflowTasks.projectId, project.id),
          eq(workflowTasks.tenantId, auth.tenantId),
          inArray(workflowTasks.id, draft.affectedTaskIds),
          inArray(workflowTasks.status, ["pending", "ready"])
        ));
      }
      await db.insert(auditEvents).values({
        tenantId: auth.tenantId, actorUserId: auth.userId,
        action: "discovery.question.created", targetType: "discovery_question", targetId: created.id,
        metadata: { questionKey: created.questionKey, affectedTaskCount: created.affectedTaskIds.length }
      });
      return { kind: "created" as const, question: created };
    });
    if (result.kind === "project_missing") return reply.code(404).send({ error: "project_not_found" });
    if (result.kind === "task_reference_invalid") return reply.code(400).send({ error: "affected_task_not_in_project" });
    if (result.kind === "create_failed") return reply.code(500).send({ error: "discovery_question_create_failed" });
    return reply.code(201).send(result.question);
  });

  app.post<{ Params: { projectId: string; questionId: string } }>(
    "/projects/:projectId/discovery/questions/:questionId/answer",
    { preHandler: [authenticate, requirePermission("project:write")] },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.code(401).send({ error: "unauthorized" });
      if (!isUuid(request.params.projectId) || !isUuid(request.params.questionId)) {
        return reply.code(400).send({ error: "invalid_identifier" });
      }
      if (!hasValidCsrf(request, auth)) return csrfFailure(reply);
      const body = request.body as Record<string, unknown> | null;
      if (!body || typeof body.optionId !== "string" ||
        (body.note !== undefined && typeof body.note !== "string")) {
        return reply.code(400).send({ error: "invalid_discovery_answer" });
      }
      const optionId = body.optionId as string;
      const note = typeof body.note === "string" ? body.note.slice(0, 4_000) : "";
      const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
        const [row] = await db.select().from(discoveryQuestions).where(and(
          eq(discoveryQuestions.id, request.params.questionId),
          eq(discoveryQuestions.projectId, request.params.projectId),
          eq(discoveryQuestions.tenantId, auth.tenantId)
        )).for("update").limit(1);
        if (!row) return { kind: "missing" as const };
        const question: DiscoveryQuestion = {
          id: row.questionKey, prompt: row.prompt, rationale: row.rationale,
          options: row.options, affectedTaskIds: row.affectedTaskIds,
          source: row.source as unknown as DiscoverySource,
          status: row.status.toUpperCase() as DiscoveryQuestion["status"]
        };
        let resolved: ReturnType<typeof resolveDiscoveryQuestion>;
        try {
          resolved = resolveDiscoveryQuestion(question, optionId, auth.userId, new Date().toISOString());
        } catch {
          return { kind: "invalid_decision" as const };
        }
        const [updated] = await db.update(discoveryQuestions).set({
          status: "answered", answerOptionId: optionId, answeredBy: auth.userId,
          answeredAt: new Date(resolved.decision.decidedAt), updatedAt: new Date()
        }).where(eq(discoveryQuestions.id, row.id)).returning();
        await db.insert(discoveryDecisions).values({
          tenantId: auth.tenantId, projectId: row.projectId, questionId: row.id,
          optionId, decidedBy: auth.userId, authority: "HUMAN",
          decisionNote: note
        });
        await refreshTasksAfterQuestionResolution(db, row.projectId, row.affectedTaskIds);
        await db.insert(auditEvents).values({
          tenantId: auth.tenantId, actorUserId: auth.userId,
          action: "discovery.question.answered", targetType: "discovery_question", targetId: row.id,
          metadata: { optionId, authority: "HUMAN" }
        });
        return { kind: "answered" as const, question: updated };
      });
      if (result.kind === "missing") return reply.code(404).send({ error: "discovery_question_not_found" });
      if (result.kind === "invalid_decision") return reply.code(409).send({ error: "discovery_question_or_option_invalid" });
      return result.question;
    }
  );

  app.get<{ Params: { projectId: string } }>("/projects/:projectId/readiness", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });
    const rows = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [project] = await db.select({ id: projects.id }).from(projects)
        .where(eq(projects.id, request.params.projectId)).limit(1);
      if (!project) return null;
      return db.select().from(readinessCheckRecords).where(and(
        eq(readinessCheckRecords.tenantId, auth.tenantId),
        eq(readinessCheckRecords.projectId, request.params.projectId)
      )).orderBy(readinessCheckRecords.checkKey);
    });
    if (!rows) return reply.code(404).send({ error: "project_not_found" });
    return { checks: rows, evaluation: evaluateReadinessGate(rows.map(toReadinessCheck)) };
  });

  app.put<{ Params: { projectId: string; checkKey: string } }>(
    "/projects/:projectId/readiness/:checkKey",
    { preHandler: [authenticate, requirePermission("project:write")] },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.code(401).send({ error: "unauthorized" });
      if (!isUuid(request.params.projectId) || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(request.params.checkKey)) {
        return reply.code(400).send({ error: "invalid_readiness_identifier" });
      }
      if (!hasValidCsrf(request, auth)) return csrfFailure(reply);
      const body = request.body as Record<string, unknown> | null;
      if (!body || typeof body.title !== "string" ||
        !["critical", "conditional", "informational"].includes(String(body.severity)) ||
        !["open", "pass", "not_applicable"].includes(String(body.status)) ||
        (body.verifiedBy !== undefined && !["human", "ai"].includes(String(body.verifiedBy))) ||
        (body.evidenceRef !== undefined && typeof body.evidenceRef !== "string") ||
        (body.rationale !== undefined && typeof body.rationale !== "string")) {
        return reply.code(400).send({ error: "invalid_readiness_check" });
      }
      if (body.status === "pass" && (typeof body.evidenceRef !== "string" || !body.evidenceRef.trim())) {
        return reply.code(400).send({ error: "readiness_evidence_required" });
      }
      if (body.status === "not_applicable" && (typeof body.rationale !== "string" || !body.rationale.trim())) {
        return reply.code(400).send({ error: "readiness_rationale_required" });
      }
      const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
        const [project] = await db.select({ id: projects.id }).from(projects)
          .where(eq(projects.id, request.params.projectId)).limit(1);
        if (!project) return null;
        const values = {
          title: (body.title as string).slice(0, 240), severity: body.severity as string,
          status: body.status as "open" | "pass" | "not_applicable",
          verifiedBy: body.verifiedBy as string | undefined,
          evidenceRef: body.evidenceRef as string | undefined,
          rationale: body.rationale as string | undefined,
          updatedBy: auth.userId, updatedAt: new Date()
        };
        const [existing] = await db.select().from(readinessCheckRecords).where(and(
          eq(readinessCheckRecords.tenantId, auth.tenantId),
          eq(readinessCheckRecords.projectId, project.id),
          eq(readinessCheckRecords.checkKey, request.params.checkKey)
        )).limit(1);
        const [saved] = existing
          ? await db.update(readinessCheckRecords).set(values).where(eq(readinessCheckRecords.id, existing.id)).returning()
          : await db.insert(readinessCheckRecords).values({
            tenantId: auth.tenantId, projectId: project.id, checkKey: request.params.checkKey, ...values
          }).returning();
        if (!saved) return null;
        await db.insert(auditEvents).values({
          tenantId: auth.tenantId, actorUserId: auth.userId,
          action: "readiness.check.updated", targetType: "readiness_check", targetId: saved.id,
          metadata: { checkKey: saved.checkKey, severity: saved.severity, status: saved.status }
        });
        return saved;
      });
      if (!result) return reply.code(404).send({ error: "project_not_found" });
      return result;
    }
  );
};
