import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, tenants, users, workflowTasks, workflowRuns } from "@karmester/database";
import { createServer } from "../src/server.js";
import { claimNextTask, checkpointAndBlockTask, completeTask, failTask, heartbeatTask, recoverExpiredLeases } from "../src/workflows/engine.js";

const connectionString = process.env.DATABASE_URL;
const database = connectionString ? createDatabase(connectionString) : undefined;
const app = database ? createServer({ database, secureCookies: false }) : undefined;

function getCookies(response: { headers: Record<string, string | string[] | undefined> }): string {
  const values = response.headers["set-cookie"];
  return (Array.isArray(values) ? values : [values])
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.split(";")[0])
    .join("; ");
}

describe.skipIf(!database || !app)("workflow planning and orchestration API", () => {
  const email = `workflow-${randomUUID()}@example.test`;
  const password = "correct horse battery staple";
  const tenantSlug = `workflow-tenant-${randomUUID()}`;
  let tenantId: string | undefined;

  beforeAll(async () => {
    await app!.ready();
  });

  afterAll(async () => {
    if (tenantId) {
      await database!.withTenantScope(tenantId, async (db) => {
        await db.delete(tenants).where(eq(tenants.id, tenantId!));
      });
    }
    await database!.db.delete(users).where(eq(users.email, email));
    await app!.close();
    await database!.close();
  });

  it("persists an idempotent DAG, enforces stage gates, leases tasks and completes a workflow", async () => {
    const registration = await app!.inject({
      method: "POST",
      url: "/auth/register",
      payload: {
        email,
        password,
        tenantName: "Workflow Integration Workspace",
        tenantSlug
      }
    });
    expect(registration.statusCode).toBe(201);
    const session = registration.json();
    tenantId = session.user.tenantId;
    const cookies = getCookies(registration);

    const projectResponse = await app!.inject({
      method: "POST",
      url: "/projects/",
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: { name: "Workflow Test Project", slug: "workflow-test-project" }
    });
    expect(projectResponse.statusCode).toBe(201);
    const projectId = projectResponse.json().id as string;

    const initialDashboard = await app!.inject({
      method: "GET",
      url: `/projects/${projectId}/dashboard`,
      headers: { cookie: cookies }
    });
    expect(initialDashboard.statusCode).toBe(200);
    expect(initialDashboard.json().project.id).toBe(projectId);
    expect(initialDashboard.json().snapshot.totals.tasks).toBe(0);

    const commandCatalog = await app!.inject({
      method: "GET",
      url: "/commands?q=workflow",
      headers: { cookie: cookies }
    });
    expect(commandCatalog.statusCode).toBe(200);
    expect(commandCatalog.json().some((command: { id: string }) => command.id === "workflow.cancel")).toBe(true);

    const commandPreview = await app!.inject({
      method: "POST",
      url: "/commands/resolve",
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: { command: "workflow.cancel", projectId }
    });
    expect(commandPreview.statusCode).toBe(200);
    expect(commandPreview.json().allowed).toBe(false);
    expect(commandPreview.json().executionAvailable).toBe(false);
    expect(commandPreview.json().reasons).toContain("EXPLICIT_CONFIRMATION_REQUIRED");

    const plan = {
      idempotencyKey: `plan-${randomUUID()}`,
      stages: [
        { key: "foundation", name: "Foundation", sequence: 1, requiredGate: true },
        { key: "delivery", name: "Delivery", sequence: 2, requiredGate: false }
      ],
      tasks: [
        { key: "spec", stageKey: "foundation", title: "Finalize specification" },
        { key: "api", stageKey: "foundation", title: "Implement API" },
        { key: "test", stageKey: "delivery", title: "Run tests" }
      ],
      dependencies: [
        { taskKey: "api", prerequisiteTaskKey: "spec", condition: "success" },
        { taskKey: "test", prerequisiteTaskKey: "api", condition: "success" }
      ]
    };

    const created = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/workflows`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: plan
    });
    expect(created.statusCode).toBe(201);
    const runId = created.json().id as string;

    const populatedDashboard = await app!.inject({
      method: "GET",
      url: `/projects/${projectId}/dashboard`,
      headers: { cookie: cookies }
    });
    expect(populatedDashboard.statusCode).toBe(200);
    expect(populatedDashboard.json().snapshot.totals.tasks).toBe(3);
    expect(populatedDashboard.json().snapshot.functions).toHaveLength(2);

    const questionCreated = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/discovery/questions`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: {
        questionKey: "deployment-target",
        prompt: "Which deployment target should be used?",
        rationale: "The target changes packaging and release steps.",
        options: [{ id: "cloud", label: "Cloud" }, { id: "self-hosted", label: "Self-hosted" }],
        affectedTaskIds: [],
        source: { kind: "manual", sourceId: "integration-test", capturedAt: new Date().toISOString() }
      }
    });
    expect(questionCreated.statusCode).toBe(201);
    const questionId = questionCreated.json().id as string;
    const questionAnswered = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/discovery/questions/${questionId}/answer`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: { optionId: "cloud", note: "Selected for the integration test." }
    });
    expect(questionAnswered.statusCode).toBe(200);
    expect(questionAnswered.json().status).toBe("answered");
    expect(questionAnswered.json().answeredBy).toBe(session.user.id);

    const aiVerifiedCheck = await app!.inject({
      method: "PUT",
      url: `/projects/${projectId}/readiness/spec-reviewed`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: { title: "Specification review", severity: "critical", status: "pass",
        verifiedBy: "ai", evidenceRef: "test://spec-review" }
    });
    expect(aiVerifiedCheck.statusCode).toBe(200);
    const blockedReadiness = await app!.inject({
      method: "GET", url: `/projects/${projectId}/readiness`, headers: { cookie: cookies }
    });
    expect(blockedReadiness.statusCode).toBe(200);
    expect(blockedReadiness.json().evaluation.status).toBe("BLOCKED");
    const humanVerifiedCheck = await app!.inject({
      method: "PUT",
      url: `/projects/${projectId}/readiness/spec-reviewed`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: { title: "Specification review", severity: "critical", status: "pass",
        verifiedBy: "human", evidenceRef: "test://spec-review" }
    });
    expect(humanVerifiedCheck.statusCode).toBe(200);
    const readyReadiness = await app!.inject({
      method: "GET", url: `/projects/${projectId}/readiness`, headers: { cookie: cookies }
    });
    expect(readyReadiness.json().evaluation.status).toBe("READY");

    const supervision = await app!.inject({
      method: "GET", url: `/projects/${projectId}/supervision`, headers: { cookie: cookies }
    });
    expect(supervision.statusCode).toBe(200);
    expect(Array.isArray(supervision.json().findings)).toBe(true);

    const duplicate = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/workflows`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: plan
    });
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json().id).toBe(runId);

    const started = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/workflows/${runId}/start`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken }
    });
    expect(started.statusCode).toBe(202);
    expect(started.json().readyTaskCount).toBe(1);
    expect(started.json().run.status).toBe("queued");

    const firstTask = await claimNextTask(database!, { tenantId: tenantId!, workerId: "worker-alpha" });
    expect(firstTask?.task.taskKey).toBe("spec");
    expect(await heartbeatTask(database!, { tenantId: tenantId!, workerId: "worker-beta" }, firstTask!.task.id)).toBe(false);
    expect(await heartbeatTask(database!, { tenantId: tenantId!, workerId: "worker-alpha" }, firstTask!.task.id)).toBe(true);
    expect(await completeTask(database!, { tenantId: tenantId!, workerId: "worker-alpha" }, firstTask!.task.id, { checksum: "spec-v1" })).toBe(true);

    const secondTask = await claimNextTask(database!, { tenantId: tenantId!, workerId: "worker-alpha" });
    expect(secondTask?.task.taskKey).toBe("api");
    expect(await completeTask(database!, { tenantId: tenantId!, workerId: "worker-alpha" }, secondTask!.task.id, { result: "implemented" })).toBe(true);

    const awaitingApproval = await app!.inject({
      method: "GET",
      url: `/projects/${projectId}/workflows/${runId}`,
      headers: { cookie: cookies }
    });
    expect(awaitingApproval.statusCode).toBe(200);
    expect(awaitingApproval.json().run.status).toBe("awaiting_approval");
    expect(awaitingApproval.json().gates).toHaveLength(1);
    expect(awaitingApproval.json().tasks.find((task: { taskKey: string }) => task.taskKey === "test").status).toBe("pending");

    const gateId = awaitingApproval.json().gates[0].id as string;
    const approval = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/workflows/${runId}/gates/${gateId}/resolve`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: { decision: "approved", note: "Foundation review passed." }
    });
    expect(approval.statusCode).toBe(200);

    const finalTask = await claimNextTask(database!, { tenantId: tenantId!, workerId: "worker-alpha" });
    expect(finalTask?.task.taskKey).toBe("test");
    expect(await completeTask(database!, { tenantId: tenantId!, workerId: "worker-alpha" }, finalTask!.task.id)).toBe(true);

    const completed = await app!.inject({
      method: "GET",
      url: `/projects/${projectId}/workflows/${runId}`,
      headers: { cookie: cookies }
    });
    expect(completed.json().run.status).toBe("completed");

    const retryPlan = {
      idempotencyKey: `retry-${randomUUID()}`,
      stages: [{ key: "retry-stage", name: "Retry Stage", sequence: 1 }],
      tasks: [{ key: "flaky", stageKey: "retry-stage", title: "Retryable task", maxAttempts: 3 }],
      dependencies: []
    };
    const retryCreated = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/workflows`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: retryPlan
    });
    expect(retryCreated.statusCode).toBe(201);
    const retryRunId = retryCreated.json().id as string;

    const retryStarted = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/workflows/${retryRunId}/start`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken }
    });
    expect(retryStarted.statusCode).toBe(202);

    const paused = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/workflows/${retryRunId}/pause`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken }
    });
    expect(paused.statusCode).toBe(200);
    expect(await claimNextTask(database!, { tenantId: tenantId!, workerId: "worker-retry" })).toBeNull();

    const resumed = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/workflows/${retryRunId}/resume`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken }
    });
    expect(resumed.statusCode).toBe(200);

    const attemptOne = await claimNextTask(database!, { tenantId: tenantId!, workerId: "worker-retry" });
    expect(attemptOne?.task.taskKey).toBe("flaky");
    expect(await failTask(database!, { tenantId: tenantId!, workerId: "worker-retry" }, attemptOne!.task.id, "TEMP", "temporary failure"))
      .toBe("retry_scheduled");

    await database!.withTenantScope(tenantId!, async (db) => {
      await db.update(workflowTasks).set({ availableAt: new Date(0) })
        .where(eq(workflowTasks.id, attemptOne!.task.id));
    });
    const attemptTwo = await claimNextTask(database!, { tenantId: tenantId!, workerId: "worker-retry" });
    expect(attemptTwo?.attemptNumber).toBe(2);

    await database!.withTenantScope(tenantId!, async (db) => {
      await db.update(workflowTasks).set({ leaseExpiresAt: new Date(0) })
        .where(eq(workflowTasks.id, attemptTwo!.task.id));
    });
    const recovered = await recoverExpiredLeases(database!, tenantId!);
    expect(recovered).toEqual({ recovered: 1, exhausted: 0 });

    await database!.withTenantScope(tenantId!, async (db) => {
      await db.update(workflowTasks).set({ availableAt: new Date(0) })
        .where(eq(workflowTasks.id, attemptTwo!.task.id));
    });
    const attemptThree = await claimNextTask(database!, { tenantId: tenantId!, workerId: "worker-retry" });
    expect(attemptThree?.attemptNumber).toBe(3);
    expect(await failTask(database!, { tenantId: tenantId!, workerId: "worker-retry" }, attemptThree!.task.id, "FATAL", "retry budget exhausted"))
      .toBe("failed");

    const [failedRun] = await database!.withTenantScope(tenantId!, (db) =>
      db.select().from(workflowRuns).where(eq(workflowRuns.id, retryRunId)).limit(1)
    );
    expect(failedRun.status).toBe("failed");

    const checkpointPlan = {
      idempotencyKey: `checkpoint-${randomUUID()}`,
      stages: [{ key: "checkpoint-stage", name: "Checkpoint Stage", sequence: 1 }],
      tasks: [{ key: "wait-for-answer", stageKey: "checkpoint-stage", title: "Wait for user decision" }],
      dependencies: []
    };
    const checkpointCreated = await app!.inject({
      method: "POST", url: `/projects/${projectId}/workflows`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken }, payload: checkpointPlan
    });
    expect(checkpointCreated.statusCode).toBe(201);
    const checkpointRunId = checkpointCreated.json().id as string;
    const checkpointStarted = await app!.inject({
      method: "POST", url: `/projects/${projectId}/workflows/${checkpointRunId}/start`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken }
    });
    expect(checkpointStarted.statusCode).toBe(202);
    const checkpointRun = await app!.inject({
      method: "GET", url: `/projects/${projectId}/workflows/${checkpointRunId}`,
      headers: { cookie: cookies }
    });
    const checkpointTaskId = checkpointRun.json().tasks[0].id as string;
    const checkpointClaim = await claimNextTask(database!, { tenantId: tenantId!, workerId: "worker-checkpoint" });
    expect(checkpointClaim?.task.id).toBe(checkpointTaskId);

    const waitingQuestion = await app!.inject({
      method: "POST", url: `/projects/${projectId}/discovery/questions`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: {
        questionKey: "checkpoint-user-choice",
        prompt: "Which option should the agent use?",
        rationale: "The next operation depends on the user's selection.",
        options: [{ id: "option-a", label: "Option A" }, { id: "option-b", label: "Option B" }],
        affectedTaskIds: [checkpointTaskId],
        source: { kind: "manual", sourceId: "checkpoint-test", capturedAt: new Date().toISOString() }
      }
    });
    expect(waitingQuestion.statusCode).toBe(201);
    const waitingQuestionId = waitingQuestion.json().id as string;
    expect(await checkpointAndBlockTask(database!, { tenantId: tenantId!, workerId: "worker-checkpoint" },
      checkpointTaskId, { step: "awaiting-choice", progress: 0.6 }, `QUESTION:${waitingQuestionId}`)).toBe(true);
    const blockedTask = await database!.withTenantScope(tenantId!, (db) =>
      db.select().from(workflowTasks).where(eq(workflowTasks.id, checkpointTaskId)).limit(1)
    );
    expect(blockedTask[0]?.status).toBe("blocked");
    expect(blockedTask[0]?.leaseOwner).toBeNull();
    expect(blockedTask[0]?.checkpoint).toEqual({ step: "awaiting-choice", progress: 0.6 });

    const answer = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/discovery/questions/${waitingQuestionId}/answer`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: { optionId: "option-b" }
    });
    expect(answer.statusCode).toBe(200);
    const resumedTask = await claimNextTask(database!, { tenantId: tenantId!, workerId: "worker-checkpoint" });
    expect(resumedTask?.task.id).toBe(checkpointTaskId);
    expect(resumedTask?.attemptNumber).toBe(2);
    expect(resumedTask?.task.checkpoint).toEqual({ step: "awaiting-choice", progress: 0.6 });
    expect(await completeTask(database!, { tenantId: tenantId!, workerId: "worker-checkpoint" }, checkpointTaskId)).toBe(true);

    const profileCreated = await app!.inject({
      method: "POST", url: "/agents/profiles",
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: {
        profileKey: `auto-test-${randomUUID().slice(0, 8)}`,
        name: "Capability Test Agent",
        capabilities: ["testing", "typescript"],
        allowedTools: [], permissionScopes: [], allowedProviders: [],
        maxParallelTasks: 2, enabled: true
      }
    });
    expect(profileCreated.statusCode).toBe(201);
    const assignmentPlan = {
      idempotencyKey: `auto-assignment-${randomUUID()}`,
      stages: [{ key: "assignment-stage", name: "Assignment Stage", sequence: 1 }],
      tasks: [{ key: "auto-task", stageKey: "assignment-stage", title: "Auto assigned task" }],
      dependencies: []
    };
    const assignmentCreated = await app!.inject({
      method: "POST", url: `/projects/${projectId}/workflows`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken }, payload: assignmentPlan
    });
    const assignmentRunId = assignmentCreated.json().id as string;
    const assignmentStarted = await app!.inject({
      method: "POST", url: `/projects/${projectId}/workflows/${assignmentRunId}/start`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken }
    });
    expect(assignmentStarted.statusCode).toBe(202);
    const assignmentRun = await app!.inject({
      method: "GET", url: `/projects/${projectId}/workflows/${assignmentRunId}`,
      headers: { cookie: cookies }
    });
    const autoTaskId = assignmentRun.json().tasks[0].id as string;
    const autoAssigned = await app!.inject({
      method: "POST",
      url: `/agents/projects/${projectId}/tasks/${autoTaskId}/assign`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: { requiredCapabilities: ["testing"] }
    });
    expect(autoAssigned.statusCode).toBe(202);
    expect(autoAssigned.json().run.agentProfileId).toBe(profileCreated.json().id);
    expect(autoAssigned.json().assignment.selectedAgentId).toBe(profileCreated.json().id);

    const invalidCycle = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/workflows`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken },
      payload: {
        idempotencyKey: `cycle-${randomUUID()}`,
        stages: [{ key: "cycle", name: "Cycle", sequence: 1 }],
        tasks: [
          { key: "a", stageKey: "cycle", title: "A" },
          { key: "b", stageKey: "cycle", title: "B" }
        ],
        dependencies: [
          { taskKey: "a", prerequisiteTaskKey: "b" },
          { taskKey: "b", prerequisiteTaskKey: "a" }
        ]
      }
    });
    expect(invalidCycle.statusCode).toBe(400);
    expect(invalidCycle.json().error).toBe("invalid_dependency_graph");
  });
});
