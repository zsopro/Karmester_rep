import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import {
  approvalGates, auditEvents, projects, taskDependencies, taskOutbox, workflowRuns,
  workflowStages, workflowTasks, type DatabaseRuntime
} from "@karmester/database";
import { createWorkflowRequestSchema, resolveApprovalGateRequestSchema } from "@karmester/contracts";
import { findReadyNodes, validateDag } from "@karmester/planning";
import { createAuthenticate, hasValidCsrf } from "../auth/guards.js";
import { requirePermission } from "../auth/policy.js";
import { refreshWorkflowStageTasks, resolveApprovalGate } from "./engine.js";
import "../auth/context.js";

interface WorkflowPluginOptions {
  database: DatabaseRuntime;
  secureCookies: boolean;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function uniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

function csrfFailure(reply: import("fastify").FastifyReply) {
  return reply.code(403).send({ error: "csrf_validation_failed" });
}

/**
 * Workflow endpoints persist a validated DAG and publish task-ready events
 * through a transactional outbox. Worker execution and lease ownership are
 * deliberately kept outside this user-facing route module.
 */
export const workflowRoutes: FastifyPluginAsync<WorkflowPluginOptions> = async (app, options) => {
  app.decorateRequest("auth", null);
  const authenticate = createAuthenticate(options.database, options.secureCookies);

  app.get<{ Params: { projectId: string } }>("/:projectId/workflows", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });

    return options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(workflowRuns).where(and(
        eq(workflowRuns.tenantId, auth.tenantId),
        eq(workflowRuns.projectId, request.params.projectId)
      )).orderBy(desc(workflowRuns.createdAt))
    );
  });

  app.post<{ Params: { projectId: string } }>("/:projectId/workflows", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = createWorkflowRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_workflow_plan" });
    const plan = parsed.data;

    const orderingDependencies = plan.dependencies.filter((dependency) => dependency.kind !== "informational");
    const dag = validateDag(
      plan.tasks.map((task) => ({ id: task.key })),
      orderingDependencies.map((dependency) => ({
        prerequisiteId: dependency.prerequisiteTaskKey,
        dependentId: dependency.taskKey
      }))
    );
    if (!dag.valid) {
      return reply.code(400).send({ error: "invalid_dependency_graph", details: dag.errors });
    }
    const stageSequenceByKey = new Map(plan.stages.map((stage) => [stage.key, stage.sequence]));
    const taskStageByKey = new Map(plan.tasks.map((task) => [task.key, task.stageKey]));
    for (const dependency of orderingDependencies) {
      const prerequisiteStage = stageSequenceByKey.get(taskStageByKey.get(dependency.prerequisiteTaskKey)!);
      const dependentStage = stageSequenceByKey.get(taskStageByKey.get(dependency.taskKey)!);
      if (prerequisiteStage !== undefined && dependentStage !== undefined && prerequisiteStage > dependentStage) {
        return reply.code(400).send({ error: "dependency_points_to_later_stage" });
      }
    }
    if (new Set(plan.stages.map((stage) => stage.sequence)).size !== plan.stages.length) {
      return reply.code(400).send({ error: "duplicate_stage_sequence" });
    }

    try {
      const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
        const [project] = await db.select({ id: projects.id }).from(projects)
          .where(eq(projects.id, request.params.projectId)).limit(1);
        if (!project) return { kind: "project_missing" as const };

        const [existing] = await db.select().from(workflowRuns).where(and(
          eq(workflowRuns.projectId, project.id),
          eq(workflowRuns.idempotencyKey, plan.idempotencyKey)
        )).limit(1);
        if (existing) return { kind: "existing" as const, run: existing };

        const [run] = await db.insert(workflowRuns).values({
          id: randomUUID(),
          tenantId: auth.tenantId,
          projectId: project.id,
          status: "draft",
          idempotencyKey: plan.idempotencyKey,
          requestedBy: auth.userId,
          inputSnapshot: {
            stages: plan.stages,
            tasks: plan.tasks,
            dependencies: plan.dependencies
          }
        }).returning();
        if (!run) return { kind: "create_failed" as const };

        const stages = await db.insert(workflowStages).values(plan.stages.map((stage) => ({
          tenantId: auth.tenantId,
          projectId: project.id,
          workflowRunId: run.id,
          stageKey: stage.key,
          name: stage.name,
          sequence: stage.sequence,
          requiredGate: stage.requiredGate
        }))).returning();

        const stageIds = new Map(stages.map((stage) => [stage.stageKey, stage.id]));
        const tasks = await db.insert(workflowTasks).values(plan.tasks.map((task) => ({
          tenantId: auth.tenantId,
          projectId: project.id,
          workflowRunId: run.id,
          stageId: stageIds.get(task.stageKey)!,
          taskKey: task.key,
          title: task.title,
          description: task.description,
          priority: task.priority,
          maxAttempts: task.maxAttempts,
          timeoutSeconds: task.timeoutSeconds,
          budget: task.budget,
          input: task.input
        }))).returning();

        const taskIds = new Map(tasks.map((task) => [task.taskKey, task.id]));
        if (plan.dependencies.length) {
          await db.insert(taskDependencies).values(plan.dependencies.map((dependency) => ({
            tenantId: auth.tenantId,
            projectId: project.id,
            taskId: taskIds.get(dependency.taskKey)!,
            prerequisiteTaskId: taskIds.get(dependency.prerequisiteTaskKey)!,
            condition: dependency.condition,
            kind: dependency.kind,
            assumptionNote: dependency.assumptionNote,
            assumptionApproved: false
          })));
        }

        await db.insert(auditEvents).values({
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          action: "workflow.plan.created",
          targetType: "workflow_run",
          targetId: run.id,
          metadata: {
            stages: stages.length,
            tasks: tasks.length,
            dependencies: plan.dependencies.length,
            topologicalOrder: dag.topologicalOrder
          }
        });
        return { kind: "created" as const, run };
      });

      if (result.kind === "project_missing") return reply.code(404).send({ error: "project_not_found" });
      if (result.kind === "create_failed") return reply.code(500).send({ error: "workflow_create_failed" });
      return reply.code(result.kind === "existing" ? 200 : 201).send(result.run);
    } catch (error) {
      if (uniqueViolation(error)) return reply.code(409).send({ error: "workflow_plan_conflict" });
      throw error;
    }
  });

  app.get<{ Params: { projectId: string; runId: string } }>("/:projectId/workflows/:runId", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId) || !isUuid(request.params.runId)) {
      return reply.code(400).send({ error: "invalid_identifier" });
    }

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [run] = await db.select().from(workflowRuns).where(and(
        eq(workflowRuns.id, request.params.runId),
        eq(workflowRuns.projectId, request.params.projectId)
      )).limit(1);
      if (!run) return null;

      const stages = await db.select().from(workflowStages)
        .where(eq(workflowStages.workflowRunId, run.id))
        .orderBy(workflowStages.sequence);
      const tasks = await db.select().from(workflowTasks)
        .where(eq(workflowTasks.workflowRunId, run.id))
        .orderBy(workflowTasks.priority);
      const taskIds = tasks.map((task) => task.id);
      const dependencies = taskIds.length
        ? await db.select().from(taskDependencies).where(inArray(taskDependencies.taskId, taskIds))
        : [];
      const gates = await db.select().from(approvalGates)
        .where(eq(approvalGates.workflowRunId, run.id));
      return { run, stages, tasks, dependencies, gates };
    });

    if (!result) return reply.code(404).send({ error: "workflow_not_found" });
    return result;
  });

  app.post<{ Params: { projectId: string; runId: string } }>("/:projectId/workflows/:runId/start", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId) || !isUuid(request.params.runId)) {
      return reply.code(400).send({ error: "invalid_identifier" });
    }
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [run] = await db.select().from(workflowRuns).where(and(
        eq(workflowRuns.id, request.params.runId),
        eq(workflowRuns.projectId, request.params.projectId)
      )).for("update").limit(1);
      if (!run) return { kind: "missing" as const };
      if (run.status !== "draft") return { kind: "not_draft" as const };

      const stages = await db.select().from(workflowStages)
        .where(eq(workflowStages.workflowRunId, run.id))
        .orderBy(workflowStages.sequence);
      const firstStage = stages[0];
      if (!firstStage) return { kind: "no_ready_tasks" as const };

      const tasks = await db.select().from(workflowTasks).where(eq(workflowTasks.workflowRunId, run.id));
      const ids = tasks.map((task) => task.id);
      const dependencies = ids.length
        ? await db.select().from(taskDependencies).where(inArray(taskDependencies.taskId, ids))
        : [];
      const keyById = new Map(tasks.map((task) => [task.id, task.taskKey]));
      const edges = dependencies
        .filter((dependency) => dependency.kind !== "informational" &&
          !(dependency.kind === "soft" && dependency.assumptionApproved))
        .map((dependency) => ({
          prerequisiteId: keyById.get(dependency.prerequisiteTaskId) ?? "",
          dependentId: keyById.get(dependency.taskId) ?? ""
        }));
      const dag = validateDag(tasks.map((task) => ({ id: task.taskKey })), edges);
      if (!dag.valid) return { kind: "invalid_graph" as const };

      const readyKeys = findReadyNodes(
        tasks.map((task) => ({ id: task.taskKey })),
        edges,
        new Set(tasks.filter((task) => task.status === "completed").map((task) => task.taskKey))
      );
      const readyTasks = tasks.filter((task) => task.stageId === firstStage.id && readyKeys.includes(task.taskKey));
      if (!readyTasks.length) return { kind: "no_ready_tasks" as const };

      for (const task of readyTasks) {
        const nextVersion = task.version + 1;
        await db.update(workflowTasks).set({
          status: "ready",
          version: nextVersion,
          updatedAt: new Date()
        }).where(eq(workflowTasks.id, task.id));

        await db.insert(taskOutbox).values({
          tenantId: auth.tenantId,
          projectId: run.projectId,
          taskId: task.id,
          eventType: "task.ready",
          idempotencyKey: `${run.id}:${task.id}:ready:v${nextVersion}`,
          payload: { workflowRunId: run.id, taskKey: task.taskKey }
        });
      }

      const stageIds = [...new Set(readyTasks.map((task) => task.stageId))];
      await db.update(workflowStages).set({ status: "ready" })
        .where(inArray(workflowStages.id, stageIds));

      const [updatedRun] = await db.update(workflowRuns).set({
        status: "queued",
        startedAt: new Date(),
        updatedAt: new Date()
      }).where(eq(workflowRuns.id, run.id)).returning();

      await db.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "workflow.run.queued",
        targetType: "workflow_run",
        targetId: run.id,
        metadata: { readyTaskCount: readyTasks.length }
      });
      return { kind: "queued" as const, run: updatedRun, readyTaskCount: readyTasks.length };
    });

    if (result.kind === "missing") return reply.code(404).send({ error: "workflow_not_found" });
    if (result.kind === "not_draft") return reply.code(409).send({ error: "workflow_not_draft" });
    if (result.kind === "invalid_graph") return reply.code(409).send({ error: "persisted_dependency_graph_invalid" });
    if (result.kind === "no_ready_tasks") return reply.code(409).send({ error: "no_ready_tasks" });
    return reply.code(202).send(result);
  });

  app.post<{ Params: { projectId: string; runId: string } }>("/:projectId/workflows/:runId/pause", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId) || !isUuid(request.params.runId)) {
      return reply.code(400).send({ error: "invalid_identifier" });
    }
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const [run] = await options.database.withTenantScope(auth.tenantId, (db) =>
      db.update(workflowRuns).set({ status: "paused", updatedAt: new Date() })
        .where(and(
          eq(workflowRuns.id, request.params.runId),
          eq(workflowRuns.projectId, request.params.projectId),
          inArray(workflowRuns.status, ["queued", "running", "awaiting_approval"])
        )).returning()
    );
    if (!run) return reply.code(409).send({ error: "workflow_not_pauseable" });
    await options.database.withTenantScope(auth.tenantId, (db) => db.insert(auditEvents).values({
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      action: "workflow.run.paused",
      targetType: "workflow_run",
      targetId: run.id
    }));
    return run;
  });


  app.post<{ Params: { projectId: string; runId: string } }>("/:projectId/workflows/:runId/resume", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId) || !isUuid(request.params.runId)) {
      return reply.code(400).send({ error: "invalid_identifier" });
    }
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [run] = await db.update(workflowRuns).set({
        status: "queued",
        updatedAt: new Date()
      }).where(and(
        eq(workflowRuns.id, request.params.runId),
        eq(workflowRuns.projectId, request.params.projectId),
        eq(workflowRuns.status, "paused")
      )).returning();

      if (!run) return null;
      await db.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "workflow.run.resumed",
        targetType: "workflow_run",
        targetId: run.id
      });
      return run;
    });

    if (!result) return reply.code(409).send({ error: "workflow_not_resumable" });
    return reply.code(200).send(result);
  });



  app.post<{ Params: { projectId: string; runId: string; dependencyId: string } }>(
    "/:projectId/workflows/:runId/dependencies/:dependencyId/approve-assumption",
    { preHandler: [authenticate, requirePermission("workflow:approve")] },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.code(401).send({ error: "unauthorized" });
      if (!isUuid(request.params.projectId) || !isUuid(request.params.runId) ||
        !isUuid(request.params.dependencyId)) return reply.code(400).send({ error: "invalid_identifier" });
      if (!hasValidCsrf(request, auth)) return csrfFailure(reply);
      const body = request.body as Record<string, unknown> | null;
      if (!body || typeof body.note !== "string" || !body.note.trim() || body.note.length > 4_000) {
        return reply.code(400).send({ error: "assumption_approval_note_required" });
      }
      const approvalNote = body.note as string;
      const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
        const [dependency] = await db.select().from(taskDependencies).where(and(
          eq(taskDependencies.id, request.params.dependencyId),
          eq(taskDependencies.projectId, request.params.projectId),
          eq(taskDependencies.tenantId, auth.tenantId)
        )).for("update").limit(1);
        if (!dependency) return { kind: "missing" as const };
        const [task] = await db.select().from(workflowTasks).where(and(
          eq(workflowTasks.id, dependency.taskId),
          eq(workflowTasks.workflowRunId, request.params.runId),
          eq(workflowTasks.projectId, request.params.projectId)
        )).limit(1);
        if (!task) return { kind: "missing" as const };
        if (dependency.kind !== "soft") return { kind: "not_soft" as const };
        if (dependency.assumptionApproved) return { kind: "already_approved" as const };
        await db.update(taskDependencies).set({ assumptionApproved: true })
          .where(eq(taskDependencies.id, dependency.id));
        const readyTaskIds = await refreshWorkflowStageTasks(db, task.stageId);
        await db.insert(auditEvents).values({
          tenantId: auth.tenantId, actorUserId: auth.userId,
          action: "workflow.dependency.assumption_approved",
          targetType: "task_dependency", targetId: dependency.id,
          metadata: { taskId: task.id, prerequisiteTaskId: dependency.prerequisiteTaskId,
            approvalNote: approvalNote.trim(), authority: "HUMAN" }
        });
        return { kind: "approved" as const, dependencyId: dependency.id, readyTaskIds };
      });
      if (result.kind === "missing") return reply.code(404).send({ error: "workflow_dependency_not_found" });
      if (result.kind === "not_soft") return reply.code(409).send({ error: "dependency_is_not_soft" });
      if (result.kind === "already_approved") return reply.code(409).send({ error: "assumption_already_approved" });
      return reply.code(200).send(result);
    }
  );

  app.post<{ Params: { projectId: string; runId: string; gateId: string } }>(
    "/:projectId/workflows/:runId/gates/:gateId/resolve",
    { preHandler: [authenticate, requirePermission("workflow:approve")] },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.code(401).send({ error: "unauthorized" });
      if (!isUuid(request.params.projectId) || !isUuid(request.params.runId) || !isUuid(request.params.gateId)) {
        return reply.code(400).send({ error: "invalid_identifier" });
      }
      if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

      const parsed = resolveApprovalGateRequestSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_gate_decision" });

      const result = await resolveApprovalGate(
        options.database,
        auth.tenantId,
        request.params.projectId,
        request.params.runId,
        request.params.gateId,
        auth.userId,
        parsed.data.decision,
        parsed.data.note ?? ""
      );
      if (result === "not_found") return reply.code(404).send({ error: "approval_gate_not_found" });
      if (result === "already_resolved") return reply.code(409).send({ error: "approval_gate_already_resolved" });
      return reply.code(200).send({ status: "resolved", decision: parsed.data.decision });
    }
  );

  app.post<{ Params: { projectId: string; runId: string } }>("/:projectId/workflows/:runId/cancel", {
    preHandler: [authenticate, requirePermission("project:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId) || !isUuid(request.params.runId)) {
      return reply.code(400).send({ error: "invalid_identifier" });
    }
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [run] = await db.select().from(workflowRuns).where(and(
        eq(workflowRuns.id, request.params.runId),
        eq(workflowRuns.projectId, request.params.projectId)
      )).for("update").limit(1);
      if (!run) return { kind: "missing" as const };
      if (["completed", "failed", "cancelled"].includes(run.status)) return { kind: "terminal" as const };

      const tasks = await db.select().from(workflowTasks).where(eq(workflowTasks.workflowRunId, run.id));
      for (const task of tasks) {
        if (["completed", "cancelled", "skipped"].includes(task.status)) continue;
        const nextVersion = task.version + 1;
        await db.update(workflowTasks).set({
          status: "cancelled",
          leaseOwner: null,
          leaseExpiresAt: null,
          finishedAt: new Date(),
          updatedAt: new Date(),
          version: nextVersion
        }).where(eq(workflowTasks.id, task.id));

        if (task.status === "running") {
          await db.insert(taskOutbox).values({
            tenantId: auth.tenantId,
            projectId: run.projectId,
            taskId: task.id,
            eventType: "task.cancel",
            idempotencyKey: `${run.id}:${task.id}:cancel:v${nextVersion}`,
            payload: { workflowRunId: run.id, taskKey: task.taskKey }
          });
        }
      }

      const [updated] = await db.update(workflowRuns).set({
        status: "cancelled",
        finishedAt: new Date(),
        updatedAt: new Date()
      }).where(eq(workflowRuns.id, run.id)).returning();

      await db.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "workflow.run.cancelled",
        targetType: "workflow_run",
        targetId: run.id
      });
      return { kind: "cancelled" as const, run: updated };
    });

    if (result.kind === "missing") return reply.code(404).send({ error: "workflow_not_found" });
    if (result.kind === "terminal") return reply.code(409).send({ error: "workflow_already_terminal" });
    return reply.code(200).send(result.run);
  });
};
