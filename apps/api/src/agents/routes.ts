import { and, desc, eq, inArray } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import {
  createAgentProfileRequestSchema,
  createAgentRunRequestSchema,
  updateAgentProfileRequestSchema
} from "@karmester/contracts";
import {
  agentProfiles,
  agentRuns,
  auditEvents,
  workflowRuns,
  workflowTasks,
  type DatabaseRuntime
} from "@karmester/database";
import { assignAgent } from "@karmester/planning";
import { createAuthenticate, hasValidCsrf } from "../auth/guards.js";
import { requirePermission } from "../auth/policy.js";
import "../auth/context.js";

interface AgentRoutesOptions {
  database: DatabaseRuntime;
  secureCookies: boolean;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function csrfFailure(reply: import("fastify").FastifyReply) {
  return reply.code(403).send({ error: "csrf_validation_failed" });
}

export const agentRoutes: FastifyPluginAsync<AgentRoutesOptions> = async (app, options) => {
  app.decorateRequest("auth", null);
  const authenticate = createAuthenticate(options.database, options.secureCookies);

  app.get("/profiles", {
    preHandler: [authenticate, requirePermission("agents:manage")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    return options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(agentProfiles)
        .where(eq(agentProfiles.tenantId, auth.tenantId))
        .orderBy(agentProfiles.profileKey)
    );
  });

  app.post("/profiles", {
    preHandler: [authenticate, requirePermission("agents:manage")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = createAgentProfileRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_agent_profile" });

    const input = parsed.data;
    const [profile] = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [created] = await db.insert(agentProfiles).values({
        tenantId: auth.tenantId,
        profileKey: input.profileKey,
        name: input.name,
        description: input.description,
        capabilities: input.capabilities,
        allowedTools: input.allowedTools,
        permissionScopes: input.permissionScopes,
        allowedProviders: input.allowedProviders,
        contextBudgetTokens: input.contextBudgetTokens,
        outputTokens: input.outputTokens,
        maxEstimatedCostMicros: input.maxEstimatedCostMicros,
        maxParallelTasks: input.maxParallelTasks,
        requireStructuredOutput: input.requireStructuredOutput,
        allowSideEffects: input.allowSideEffects,
        enabled: input.enabled,
        createdBy: auth.userId
      }).returning();

      if (created) {
        await db.insert(auditEvents).values({
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          action: "agent.profile.created",
          targetType: "agent_profile",
          targetId: created.id,
          metadata: { profileKey: created.profileKey, allowedTools: created.allowedTools }
        });
      }
      return [created];
    });

    if (!profile) return reply.code(409).send({ error: "agent_profile_conflict" });
    return reply.code(201).send(profile);
  });

  app.patch<{ Params: { profileId: string } }>("/profiles/:profileId", {
    preHandler: [authenticate, requirePermission("agents:manage")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.profileId)) return reply.code(400).send({ error: "invalid_profile_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = updateAgentProfileRequestSchema.safeParse(request.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return reply.code(400).send({ error: "invalid_agent_profile_update" });
    }

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [updated] = await db.update(agentProfiles).set({
        ...parsed.data,
        updatedAt: new Date()
      }).where(and(
        eq(agentProfiles.id, request.params.profileId),
        eq(agentProfiles.tenantId, auth.tenantId)
      )).returning();

      if (updated) {
        await db.insert(auditEvents).values({
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          action: "agent.profile.updated",
          targetType: "agent_profile",
          targetId: updated.id,
          metadata: { changedFields: Object.keys(parsed.data) }
        });
      }
      return updated ?? null;
    });

    if (!result) return reply.code(404).send({ error: "agent_profile_not_found" });
    return result;
  });

  app.post<{ Params: { projectId: string; taskId: string } }>(
    "/projects/:projectId/tasks/:taskId/assign",
    { preHandler: [authenticate, requirePermission("project:write")] },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.code(401).send({ error: "unauthorized" });
      if (!isUuid(request.params.projectId) || !isUuid(request.params.taskId)) {
        return reply.code(400).send({ error: "invalid_identifier" });
      }
      if (!hasValidCsrf(request, auth)) return csrfFailure(reply);
      const body = request.body as Record<string, unknown> | null;
      if (!body || !Array.isArray(body.requiredCapabilities) ||
        !body.requiredCapabilities.every((item) => typeof item === "string" && item.trim().length > 0) ||
        (body.preferredProfileIds !== undefined && (!Array.isArray(body.preferredProfileIds) ||
          !body.preferredProfileIds.every((item) => typeof item === "string" && isUuid(item))))) {
        return reply.code(400).send({ error: "invalid_agent_assignment_request" });
      }

      const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
        const [task] = await db.select().from(workflowTasks).where(and(
          eq(workflowTasks.id, request.params.taskId),
          eq(workflowTasks.projectId, request.params.projectId),
          eq(workflowTasks.tenantId, auth.tenantId)
        )).for("update").limit(1);
        if (!task) return { kind: "task_missing" as const };
        if (task.status !== "ready") return { kind: "task_not_ready" as const };
        if (task.attemptCount >= task.maxAttempts) return { kind: "attempt_limit" as const };
        const [workflow] = await db.select({ id: workflowRuns.id }).from(workflowRuns).where(and(
          eq(workflowRuns.id, task.workflowRunId),
          eq(workflowRuns.projectId, task.projectId),
          inArray(workflowRuns.status, ["queued", "running"])
        )).limit(1);
        if (!workflow) return { kind: "workflow_not_running" as const };

        const profiles = await db.select().from(agentProfiles).where(and(
          eq(agentProfiles.tenantId, auth.tenantId), eq(agentProfiles.enabled, true)
        )).orderBy(agentProfiles.profileKey).for("update");
        const activeRuns = await db.select({ profileId: agentRuns.agentProfileId })
          .from(agentRuns).where(and(
            eq(agentRuns.tenantId, auth.tenantId),
            inArray(agentRuns.status, ["queued", "running"])
          ));
        const activeCounts = new Map<string, number>();
        for (const run of activeRuns) activeCounts.set(run.profileId, (activeCounts.get(run.profileId) ?? 0) + 1);
        const assignment = assignAgent({
          capabilities: body.requiredCapabilities as string[],
          preferredAgentIds: body.preferredProfileIds as string[] | undefined
        }, profiles.map((profile) => ({
          id: profile.id, capabilities: profile.capabilities, enabled: profile.enabled,
          activeTasks: activeCounts.get(profile.id) ?? 0, maxParallelTasks: profile.maxParallelTasks
        })));
        if (!assignment.selectedAgentId) return { kind: "no_agent" as const, reasons: assignment.reasons };
        const [activeRun] = await db.select({ id: agentRuns.id }).from(agentRuns).where(and(
          eq(agentRuns.tenantId, auth.tenantId), eq(agentRuns.taskId, task.id),
          inArray(agentRuns.status, ["queued", "running"])
        )).limit(1);
        if (activeRun) return { kind: "run_exists" as const };
        const [created] = await db.insert(agentRuns).values({
          tenantId: auth.tenantId, projectId: task.projectId, workflowRunId: task.workflowRunId,
          taskId: task.id, agentProfileId: assignment.selectedAgentId,
          attemptNumber: task.attemptCount + 1, status: "queued"
        }).returning();
        if (!created) return { kind: "create_failed" as const };
        await db.insert(auditEvents).values({
          tenantId: auth.tenantId, actorUserId: auth.userId,
          action: "agent.run.auto_assigned", targetType: "agent_run", targetId: created.id,
          metadata: { taskId: task.id, profileId: assignment.selectedAgentId,
            requiredCapabilities: body.requiredCapabilities, rankedProfileIds: assignment.rankedAgentIds }
        });
        return { kind: "assigned" as const, run: created, assignment };
      });
      if (result.kind === "task_missing") return reply.code(404).send({ error: "workflow_task_not_found" });
      if (result.kind === "task_not_ready") return reply.code(409).send({ error: "workflow_task_not_ready" });
      if (result.kind === "attempt_limit") return reply.code(409).send({ error: "agent_attempt_limit_reached" });
      if (result.kind === "workflow_not_running") return reply.code(409).send({ error: "workflow_not_running" });
      if (result.kind === "no_agent") return reply.code(409).send({ error: "no_eligible_agent", reasons: result.reasons });
      if (result.kind === "run_exists") return reply.code(409).send({ error: "agent_run_already_active" });
      if (result.kind === "profile_capacity") return reply.code(409).send({ error: "agent_profile_at_capacity" });
      if (result.kind === "create_failed") return reply.code(500).send({ error: "agent_run_create_failed" });
      return reply.code(202).send({ run: result.run, assignment: result.assignment });
    }
  );

  app.post<{ Params: { projectId: string; taskId: string } }>(
    "/projects/:projectId/tasks/:taskId/runs",
    { preHandler: [authenticate, requirePermission("project:write")] },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.code(401).send({ error: "unauthorized" });
      if (!isUuid(request.params.projectId) || !isUuid(request.params.taskId)) {
        return reply.code(400).send({ error: "invalid_identifier" });
      }
      if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

      const parsed = createAgentRunRequestSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_agent_run" });

      const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
        const [task] = await db.select().from(workflowTasks).where(and(
          eq(workflowTasks.id, request.params.taskId),
          eq(workflowTasks.projectId, request.params.projectId),
          eq(workflowTasks.tenantId, auth.tenantId)
        )).limit(1);
        if (!task) return { kind: "task_missing" as const };
        if (task.status !== "ready") return { kind: "task_not_ready" as const };
        if (task.attemptCount >= task.maxAttempts) return { kind: "attempt_limit" as const };

        const [workflow] = await db.select().from(workflowRuns).where(and(
          eq(workflowRuns.id, task.workflowRunId),
          eq(workflowRuns.projectId, task.projectId),
          inArray(workflowRuns.status, ["queued", "running"])
        )).limit(1);
        if (!workflow) return { kind: "workflow_not_running" as const };

        const [profile] = await db.select().from(agentProfiles).where(and(
          eq(agentProfiles.id, parsed.data.agentProfileId),
          eq(agentProfiles.tenantId, auth.tenantId),
          eq(agentProfiles.enabled, true)
        )).for("update").limit(1);
        if (!profile) return { kind: "profile_missing" as const };

        const [activeRun] = await db.select({ id: agentRuns.id }).from(agentRuns).where(and(
          eq(agentRuns.tenantId, auth.tenantId),
          eq(agentRuns.taskId, task.id),
          inArray(agentRuns.status, ["queued", "running"])
        )).limit(1);
        if (activeRun) return { kind: "run_exists" as const };
        const activeProfileRuns = await db.select({ id: agentRuns.id }).from(agentRuns).where(and(
          eq(agentRuns.tenantId, auth.tenantId),
          eq(agentRuns.agentProfileId, profile.id),
          inArray(agentRuns.status, ["queued", "running"])
        ));
        if (activeProfileRuns.length >= profile.maxParallelTasks) {
          return { kind: "profile_capacity" as const };
        }

        const [created] = await db.insert(agentRuns).values({
          tenantId: auth.tenantId,
          projectId: task.projectId,
          workflowRunId: task.workflowRunId,
          taskId: task.id,
          agentProfileId: profile.id,
          attemptNumber: task.attemptCount + 1,
          status: "queued"
        }).returning();
        if (!created) return { kind: "create_failed" as const };

        await db.insert(auditEvents).values({
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          action: "agent.run.queued",
          targetType: "agent_run",
          targetId: created.id,
          metadata: {
            projectId: task.projectId,
            taskId: task.id,
            profileId: profile.id,
            attemptNumber: created.attemptNumber
          }
        });
        return { kind: "created" as const, run: created };
      });

      if (result.kind === "task_missing") return reply.code(404).send({ error: "workflow_task_not_found" });
      if (result.kind === "task_not_ready") return reply.code(409).send({ error: "workflow_task_not_ready" });
      if (result.kind === "attempt_limit") return reply.code(409).send({ error: "agent_attempt_limit_reached" });
      if (result.kind === "workflow_not_running") return reply.code(409).send({ error: "workflow_not_running" });
      if (result.kind === "profile_missing") return reply.code(404).send({ error: "agent_profile_not_found" });
      if (result.kind === "run_exists") return reply.code(409).send({ error: "agent_run_already_active" });
      if (result.kind === "create_failed") return reply.code(500).send({ error: "agent_run_create_failed" });
      return reply.code(202).send(result.run);
    }
  );

  app.post<{ Params: { runId: string } }>("/runs/:runId/cancel", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.runId)) return reply.code(400).send({ error: "invalid_run_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [run] = await db.select().from(agentRuns).where(and(
        eq(agentRuns.id, request.params.runId),
        eq(agentRuns.tenantId, auth.tenantId)
      )).for("update").limit(1);
      if (!run) return { kind: "missing" as const };
      if (["completed", "failed", "cancelled"].includes(run.status)) {
        return { kind: "terminal" as const };
      }

      const [cancelled] = await db.update(agentRuns).set({
        status: "cancelled",
        workerId: null,
        leaseToken: null,
        leaseExpiresAt: null,
        heartbeatAt: null,
        finishedAt: new Date()
      }).where(and(
        eq(agentRuns.id, run.id),
        eq(agentRuns.tenantId, auth.tenantId),
        inArray(agentRuns.status, ["queued", "running"])
      )).returning();

      if (!cancelled) return { kind: "terminal" as const };
      await db.update(workflowTasks).set({
        status: "cancelled",
        leaseOwner: null,
        leaseExpiresAt: null,
        finishedAt: new Date(),
        updatedAt: new Date()
      }).where(and(
        eq(workflowTasks.id, run.taskId),
        eq(workflowTasks.tenantId, auth.tenantId),
        inArray(workflowTasks.status, ["pending", "ready", "running"])
      ));
      await db.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "agent.run.cancelled",
        targetType: "agent_run",
        targetId: run.id,
        metadata: { taskId: run.taskId }
      });
      return { kind: "cancelled" as const, run: cancelled };
    });

    if (result.kind === "missing") return reply.code(404).send({ error: "agent_run_not_found" });
    if (result.kind === "terminal") return reply.code(409).send({ error: "agent_run_not_cancellable" });
    return reply.code(200).send(result.run);
  });

  app.get<{ Params: { projectId: string } }>("/projects/:projectId/runs", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });

    return options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(agentRuns).where(and(
        eq(agentRuns.tenantId, auth.tenantId),
        eq(agentRuns.projectId, request.params.projectId)
      )).orderBy(desc(agentRuns.createdAt))
    );
  });
};
