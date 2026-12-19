import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, tenants, users } from "@karmester/database";
import { createServer } from "../src/server.js";
import { claimNextTask, completeTask, heartbeatTask } from "../src/workflows/engine.js";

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
