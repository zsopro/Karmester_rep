import { and, asc, eq, gt, inArray, lt, lte, notExists, sql } from "drizzle-orm";
import {
  approvalGates,
  auditEvents,
  discoveryQuestions,
  taskAttempts,
  taskDependencies,
  taskOutbox,
  workflowRuns,
  workflowStages,
  workflowTasks,
  type Database,
  type DatabaseRuntime
} from "@karmester/database";
import { retryDelayMs } from "@karmester/planning";

export interface WorkerIdentity {
  tenantId: string;
  workerId: string;
}

export interface ClaimedTask {
  task: typeof workflowTasks.$inferSelect;
  attemptNumber: number;
}

const TERMINAL = ["completed", "failed", "cancelled", "skipped"] as const;

async function enqueueReadyTask(
  db: Database,
  task: typeof workflowTasks.$inferSelect
): Promise<void> {
  const nextVersion = task.version;
  await db.insert(taskOutbox).values({
    tenantId: task.tenantId,
    projectId: task.projectId,
    taskId: task.id,
    eventType: "task.ready",
    idempotencyKey: `${task.workflowRunId}:${task.id}:ready:v${nextVersion}`,
    payload: { workflowRunId: task.workflowRunId, taskKey: task.taskKey }
  });
}

/** Claims one ready task using a row lock; concurrent workers cannot claim it twice. */
export async function claimNextTask(
  database: DatabaseRuntime,
  identity: WorkerIdentity,
  leaseSeconds = 120
): Promise<ClaimedTask | null> {
  if (!identity.workerId.trim() || leaseSeconds < 15 || leaseSeconds > 3_600) {
    throw new Error("Worker identity or lease duration is invalid.");
  }

  return database.withTenantScope(identity.tenantId, async (db) => {
    const [candidate] = await db.select({
      task: workflowTasks,
      runStatus: workflowRuns.status
    }).from(workflowTasks)
      .innerJoin(workflowRuns, eq(workflowRuns.id, workflowTasks.workflowRunId))
      .innerJoin(workflowStages, eq(workflowStages.id, workflowTasks.stageId))
      .where(and(
        eq(workflowTasks.tenantId, identity.tenantId),
        eq(workflowTasks.status, "ready"),
        lte(workflowTasks.availableAt, new Date()),
        inArray(workflowRuns.status, ["queued", "running"]),
        inArray(workflowStages.status, ["ready", "running"]),
        notExists(db.select({ id: discoveryQuestions.id }).from(discoveryQuestions).where(and(
          eq(discoveryQuestions.projectId, workflowTasks.projectId),
          eq(discoveryQuestions.status, "open"),
          sql`${discoveryQuestions.affectedTaskIds} @> jsonb_build_array(${workflowTasks.id})`
        )))
      ))
      .orderBy(asc(workflowTasks.priority), asc(workflowTasks.createdAt))
      .for("update", { skipLocked: true })
      .limit(1);

    if (!candidate) return null;
    const task = candidate.task;
    const now = new Date();
    const attemptNumber = task.attemptCount + 1;
    const [claimed] = await db.update(workflowTasks).set({
      status: "running",
      attemptCount: attemptNumber,
      leaseOwner: identity.workerId,
      leaseExpiresAt: new Date(now.getTime() + leaseSeconds * 1_000),
      heartbeatAt: now,
      startedAt: task.startedAt ?? now,
      updatedAt: now,
      version: task.version + 1
    }).where(eq(workflowTasks.id, task.id)).returning();

    await db.insert(taskAttempts).values({
      tenantId: task.tenantId,
      projectId: task.projectId,
      taskId: task.id,
      attemptNumber,
      status: "running",
      workerId: identity.workerId
    });
    await db.update(workflowRuns).set({ status: "running", updatedAt: now })
      .where(eq(workflowRuns.id, task.workflowRunId));
    await db.update(workflowStages).set({ status: "running", startedAt: now })
      .where(eq(workflowStages.id, task.stageId));

    return claimed ? { task: claimed, attemptNumber } : null;
  });
}

/** Extends a lease only while the same worker still owns a live running task. */
export async function heartbeatTask(
  database: DatabaseRuntime,
  identity: WorkerIdentity,
  taskId: string,
  leaseSeconds = 120
): Promise<boolean> {
  const now = new Date();
  const updated = await database.withTenantScope(identity.tenantId, (db) =>
    db.update(workflowTasks).set({
      heartbeatAt: now,
      leaseExpiresAt: new Date(now.getTime() + leaseSeconds * 1_000),
      updatedAt: now
    }).where(and(
      eq(workflowTasks.id, taskId),
      eq(workflowTasks.tenantId, identity.tenantId),
      eq(workflowTasks.status, "running"),
      eq(workflowTasks.leaseOwner, identity.workerId),
      gt(workflowTasks.leaseExpiresAt, now)
    )).returning({ id: workflowTasks.id })
  );
  return updated.length === 1;
}

async function releaseReadyTasks(
  db: Database,
  stageId: string
): Promise<string[]> {
  const candidates = await db.select().from(workflowTasks).where(and(
    eq(workflowTasks.stageId, stageId),
    inArray(workflowTasks.status, ["pending", "blocked"])
  ));
  const readyIds: string[] = [];
  if (candidates.length === 0) return readyIds;
  const openQuestions = await db.select({
    id: discoveryQuestions.id,
    affectedTaskIds: discoveryQuestions.affectedTaskIds
  }).from(discoveryQuestions).where(and(
    eq(discoveryQuestions.projectId, candidates[0]!.projectId),
    eq(discoveryQuestions.status, "open")
  ));

  for (const candidate of candidates) {
    const blocker = openQuestions.find((question) => question.affectedTaskIds.includes(candidate.id));
    if (blocker) {
      await db.update(workflowTasks).set({
        status: "blocked",
        blockedReason: `QUESTION:${blocker.id}`,
        updatedAt: new Date(),
        version: candidate.version + 1
      }).where(eq(workflowTasks.id, candidate.id));
      continue;
    }

    const dependencies = await db.select().from(taskDependencies)
      .where(eq(taskDependencies.taskId, candidate.id));
    let satisfied = true;
    let impossible = false;

    for (const dependency of dependencies) {
      if (dependency.kind === "informational") continue;
      if (dependency.kind === "soft" && dependency.assumptionApproved) continue;
      const [prerequisite] = await db.select({ status: workflowTasks.status })
        .from(workflowTasks).where(eq(workflowTasks.id, dependency.prerequisiteTaskId)).limit(1);
      if (!prerequisite) {
        impossible = true;
        break;
      }
      const isTerminal = (TERMINAL as readonly string[]).includes(prerequisite.status);
      if (dependency.condition === "success") {
        if (prerequisite.status === "completed") continue;
        if (isTerminal) impossible = true;
        else satisfied = false;
      } else if (!isTerminal) {
        satisfied = false;
      }
    }

    if (impossible) {
      await db.update(workflowTasks).set({
        status: "blocked", blockedReason: "DEPENDENCY_FAILED", updatedAt: new Date(),
        version: candidate.version + 1
      }).where(eq(workflowTasks.id, candidate.id));
      continue;
    }
    if (!satisfied) continue;

    const [ready] = await db.update(workflowTasks).set({
      status: "ready",
      blockedReason: null,
      updatedAt: new Date(),
      version: candidate.version + 1
    }).where(eq(workflowTasks.id, candidate.id)).returning();
    if (ready) {
      await enqueueReadyTask(db, ready);
      readyIds.push(candidate.id);
    }
  }

  return readyIds;
}

/** Re-evaluates one workflow stage after a human-approved dependency assumption. */
export async function refreshWorkflowStageTasks(db: Database, stageId: string): Promise<string[]> {
  return releaseReadyTasks(db, stageId);
}

/** Re-evaluates only tasks affected by a resolved discovery question. */
export async function refreshTasksAfterQuestionResolution(
  db: Database,
  projectId: string,
  affectedTaskIds: readonly string[]
): Promise<string[]> {
  if (affectedTaskIds.length === 0) return [];
  const affected = await db.select({
    id: workflowTasks.id, stageId: workflowTasks.stageId
  }).from(workflowTasks).where(and(
    eq(workflowTasks.projectId, projectId),
    inArray(workflowTasks.id, [...affectedTaskIds])
  ));
  const stageIds = [...new Set(affected.map((task) => task.stageId))];
  const readyIds: string[] = [];
  for (const stageId of stageIds) readyIds.push(...await releaseReadyTasks(db, stageId));
  return readyIds;
}

async function advanceAfterStageCompletion(
  db: Database,
  task: typeof workflowTasks.$inferSelect,
  actorUserId: string
): Promise<void> {
  const stageTasks = await db.select().from(workflowTasks)
    .where(eq(workflowTasks.stageId, task.stageId));
  if (!stageTasks.every((item) => item.status === "completed" || item.status === "skipped")) {
    await releaseReadyTasks(db, task.stageId);
    return;
  }

  const [stage] = await db.select().from(workflowStages)
    .where(eq(workflowStages.id, task.stageId)).limit(1);
  if (!stage) return;

  if (stage.requiredGate) {
    await db.update(workflowStages).set({ status: "awaiting_approval", finishedAt: new Date() })
      .where(eq(workflowStages.id, stage.id));
    await db.insert(approvalGates).values({
      tenantId: task.tenantId,
      projectId: task.projectId,
      workflowRunId: task.workflowRunId,
      stageId: stage.id,
      gateType: "stage_review",
      status: "pending",
      requestedBy: actorUserId
    });
    await db.update(workflowRuns).set({ status: "awaiting_approval", updatedAt: new Date() })
      .where(eq(workflowRuns.id, task.workflowRunId));
    return;
  }

  await db.update(workflowStages).set({ status: "completed", finishedAt: new Date() })
    .where(eq(workflowStages.id, stage.id));

  const stages = await db.select().from(workflowStages)
    .where(eq(workflowStages.workflowRunId, task.workflowRunId))
    .orderBy(asc(workflowStages.sequence));
  const nextStage = stages.find((item) => item.sequence > stage.sequence);

  if (!nextStage) {
    await db.update(workflowRuns).set({
      status: "completed",
      finishedAt: new Date(),
      updatedAt: new Date()
    }).where(eq(workflowRuns.id, task.workflowRunId));
    return;
  }

  await db.update(workflowStages).set({ status: "ready" })
    .where(eq(workflowStages.id, nextStage.id));
  const readyIds = await releaseReadyTasks(db, nextStage.id);
  if (readyIds.length === 0) {
    await db.update(workflowRuns).set({ status: "failed", updatedAt: new Date() })
      .where(eq(workflowRuns.id, task.workflowRunId));
  } else {
    await db.update(workflowRuns).set({ status: "queued", updatedAt: new Date() })
      .where(eq(workflowRuns.id, task.workflowRunId));
  }
}

/**
 * Saves a bounded checkpoint and relinquishes the current task lease.
 * The worker must stop executing after a successful return; the next claim is
 * a fresh attempt and is protected by the normal lease fencing checks.
 */
export async function checkpointAndBlockTask(
  database: DatabaseRuntime,
  identity: WorkerIdentity,
  taskId: string,
  checkpoint: Record<string, unknown>,
  reason: string
): Promise<boolean> {
  const serialized = JSON.stringify(checkpoint);
  if (!serialized || serialized.length > 256_000 || !reason.trim() || reason.length > 200) {
    throw new Error("INVALID_TASK_CHECKPOINT");
  }
  return database.withTenantScope(identity.tenantId, async (db) => {
    const now = new Date();
    const [task] = await db.select().from(workflowTasks).where(and(
      eq(workflowTasks.id, taskId),
      eq(workflowTasks.tenantId, identity.tenantId),
      eq(workflowTasks.status, "running"),
      eq(workflowTasks.leaseOwner, identity.workerId),
      gt(workflowTasks.leaseExpiresAt, now)
    )).for("update").limit(1);
    if (!task) return false;
    await db.update(workflowTasks).set({
      status: "blocked",
      checkpoint,
      checkpointUpdatedAt: now,
      blockedReason: reason,
      leaseOwner: null,
      leaseExpiresAt: null,
      heartbeatAt: null,
      updatedAt: now,
      version: task.version + 1
    }).where(eq(workflowTasks.id, task.id));
    await db.update(taskAttempts).set({
      status: "blocked",
      endedAt: now,
      result: { checkpointed: true, reason }
    }).where(and(
      eq(taskAttempts.taskId, task.id),
      eq(taskAttempts.attemptNumber, task.attemptCount)
    ));
    await db.insert(auditEvents).values({
      tenantId: task.tenantId,
      action: "workflow.task.checkpointed",
      targetType: "workflow_task",
      targetId: task.id,
      metadata: { reason, checkpointBytes: serialized.length, attemptNumber: task.attemptCount }
    });
    return true;
  });
}

/** Commits a successful attempt and releases dependent work in the same transaction. */
export async function completeTask(
  database: DatabaseRuntime,
  identity: WorkerIdentity,
  taskId: string,
  result: Record<string, unknown> = {}
): Promise<boolean> {
  return database.withTenantScope(identity.tenantId, async (db) => {
    const [task] = await db.select().from(workflowTasks).where(and(
      eq(workflowTasks.id, taskId),
      eq(workflowTasks.tenantId, identity.tenantId)
    )).for("update").limit(1);
    if (!task || task.status !== "running" || task.leaseOwner !== identity.workerId) return false;

    const now = new Date();
    await db.update(workflowTasks).set({
      status: "completed",
      result,
      leaseOwner: null,
      leaseExpiresAt: null,
      finishedAt: now,
      updatedAt: now,
      version: task.version + 1
    }).where(eq(workflowTasks.id, task.id));

    await db.update(taskAttempts).set({ status: "completed", endedAt: now, result })
      .where(and(
        eq(taskAttempts.taskId, task.id),
        eq(taskAttempts.attemptNumber, task.attemptCount)
      ));

    const [run] = await db.select({ requestedBy: workflowRuns.requestedBy })
      .from(workflowRuns).where(eq(workflowRuns.id, task.workflowRunId)).limit(1);
    if (!run) return false;
    await advanceAfterStageCompletion(db, task, run.requestedBy);
    return true;
  });
}

/** Records failure; retry is scheduled only while the persisted attempt budget remains. */
export async function failTask(
  database: DatabaseRuntime,
  identity: WorkerIdentity,
  taskId: string,
  errorCode: string,
  errorMessage: string
): Promise<"retry_scheduled" | "failed" | "lease_lost"> {
  return database.withTenantScope(identity.tenantId, async (db) => {
    const [task] = await db.select().from(workflowTasks).where(and(
      eq(workflowTasks.id, taskId),
      eq(workflowTasks.tenantId, identity.tenantId)
    )).for("update").limit(1);
    if (!task || task.status !== "running" || task.leaseOwner !== identity.workerId) return "lease_lost";

    const now = new Date();
    await db.update(taskAttempts).set({
      status: "failed",
      endedAt: now,
      errorCode: errorCode.slice(0, 120),
      errorMessage: errorMessage.slice(0, 10_000)
    }).where(and(
      eq(taskAttempts.taskId, task.id),
      eq(taskAttempts.attemptNumber, task.attemptCount)
    ));

    if (task.attemptCount < task.maxAttempts) {
      const nextVersion = task.version + 1;
      const availableAt = new Date(now.getTime() + retryDelayMs(task.attemptCount));
      await db.update(workflowTasks).set({
        status: "ready",
        availableAt,
        leaseOwner: null,
        leaseExpiresAt: null,
        updatedAt: now,
        version: nextVersion
      }).where(eq(workflowTasks.id, task.id));
      await db.insert(taskOutbox).values({
        tenantId: task.tenantId,
        projectId: task.projectId,
        taskId: task.id,
        eventType: "task.retry",
        idempotencyKey: `${task.workflowRunId}:${task.id}:retry:${task.attemptCount}`,
        availableAt,
        payload: { attempt: task.attemptCount, errorCode }
      });
      return "retry_scheduled";
    }

    await db.update(workflowTasks).set({
      status: "failed",
      leaseOwner: null,
      leaseExpiresAt: null,
      finishedAt: now,
      updatedAt: now,
      version: task.version + 1
    }).where(eq(workflowTasks.id, task.id));
    await db.update(workflowRuns).set({
      status: "failed",
      finishedAt: now,
      updatedAt: now
    }).where(eq(workflowRuns.id, task.workflowRunId));
    return "failed";
  });
}

/** Requeues expired worker leases; max-attempt tasks become failed instead. */
export async function recoverExpiredLeases(
  database: DatabaseRuntime,
  tenantId: string
): Promise<{ recovered: number; exhausted: number }> {
  return database.withTenantScope(tenantId, async (db) => {
    const now = new Date();
    const expired = await db.select().from(workflowTasks).where(and(
      eq(workflowTasks.tenantId, tenantId),
      eq(workflowTasks.status, "running"),
      lt(workflowTasks.leaseExpiresAt, now)
    )).for("update", { skipLocked: true });

    let recovered = 0;
    let exhausted = 0;
    for (const task of expired) {
      await db.update(taskAttempts).set({
        status: "failed",
        endedAt: now,
        errorCode: "WORKER_LEASE_EXPIRED",
        errorMessage: "Worker lease expired before task completion."
      }).where(and(
        eq(taskAttempts.taskId, task.id),
        eq(taskAttempts.attemptNumber, task.attemptCount)
      ));

      if (task.attemptCount < task.maxAttempts) {
        const version = task.version + 1;
        await db.update(workflowTasks).set({
          status: "ready",
          availableAt: new Date(now.getTime() + retryDelayMs(task.attemptCount)),
          leaseOwner: null,
          leaseExpiresAt: null,
          updatedAt: now,
          version
        }).where(eq(workflowTasks.id, task.id));
        await db.insert(taskOutbox).values({
          tenantId: task.tenantId,
          projectId: task.projectId,
          taskId: task.id,
          eventType: "task.retry",
          idempotencyKey: `${task.workflowRunId}:${task.id}:lease-retry:${task.attemptCount}`,
          availableAt: new Date(now.getTime() + retryDelayMs(task.attemptCount)),
          payload: { attempt: task.attemptCount, reason: "lease_expired" }
        });
        recovered += 1;
      } else {
        await db.update(workflowTasks).set({
          status: "failed",
          leaseOwner: null,
          leaseExpiresAt: null,
          finishedAt: now,
          updatedAt: now,
          version: task.version + 1
        }).where(eq(workflowTasks.id, task.id));
        await db.update(workflowRuns).set({
          status: "failed",
          finishedAt: now,
          updatedAt: now
        }).where(eq(workflowRuns.id, task.workflowRunId));
        exhausted += 1;
      }
    }
    return { recovered, exhausted };
  });
}


export type ApprovalDecision = "approved" | "rejected";

/** Resolves a stage gate and atomically releases the next stage or fails the run. */
export async function resolveApprovalGate(
  database: DatabaseRuntime,
  tenantId: string,
  projectId: string,
  workflowRunId: string,
  gateId: string,
  userId: string,
  decision: ApprovalDecision,
  note = ""
): Promise<"resolved" | "not_found" | "already_resolved"> {
  return database.withTenantScope(tenantId, async (db) => {
    const [gate] = await db.select().from(approvalGates).where(and(
      eq(approvalGates.id, gateId),
      eq(approvalGates.tenantId, tenantId),
      eq(approvalGates.projectId, projectId),
      eq(approvalGates.workflowRunId, workflowRunId)
    )).for("update").limit(1);
    if (!gate) return "not_found";
    if (gate.status !== "pending" || !gate.stageId) return "already_resolved";

    const now = new Date();
    await db.update(approvalGates).set({
      status: decision,
      resolvedBy: userId,
      resolutionNote: note.slice(0, 5_000),
      resolvedAt: now
    }).where(eq(approvalGates.id, gate.id));

    if (decision === "rejected") {
      await db.update(workflowStages).set({ status: "failed", finishedAt: now })
        .where(eq(workflowStages.id, gate.stageId));
      await db.update(workflowRuns).set({
        status: "failed",
        finishedAt: now,
        updatedAt: now
      }).where(eq(workflowRuns.id, gate.workflowRunId));
    } else {
      const [stage] = await db.select().from(workflowStages)
        .where(eq(workflowStages.id, gate.stageId)).limit(1);
      if (!stage) return "not_found";

      await db.update(workflowStages).set({ status: "completed", finishedAt: now })
        .where(eq(workflowStages.id, stage.id));

      const stages = await db.select().from(workflowStages)
        .where(eq(workflowStages.workflowRunId, gate.workflowRunId))
        .orderBy(asc(workflowStages.sequence));
      const nextStage = stages.find((item) => item.sequence > stage.sequence);

      if (!nextStage) {
        await db.update(workflowRuns).set({
          status: "completed",
          finishedAt: now,
          updatedAt: now
        }).where(eq(workflowRuns.id, gate.workflowRunId));
      } else {
        await db.update(workflowStages).set({ status: "ready" })
          .where(eq(workflowStages.id, nextStage.id));
        const readyIds = await releaseReadyTasks(db, nextStage.id);
        await db.update(workflowRuns).set({
          status: readyIds.length > 0 ? "queued" : "failed",
          finishedAt: readyIds.length > 0 ? null : now,
          updatedAt: now
        }).where(eq(workflowRuns.id, gate.workflowRunId));
      }
    }

    await db.insert(auditEvents).values({
      tenantId,
      actorUserId: userId,
      action: `workflow.approval_gate.${decision}`,
      targetType: "approval_gate",
      targetId: gate.id,
      metadata: { workflowRunId: gate.workflowRunId, stageId: gate.stageId }
    });

    return "resolved";
  });
}
