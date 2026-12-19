import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, tenants, users } from "@karmester/database";
import { createServer } from "../src/server.js";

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

describe.skipIf(!database || !app)("workflow planning and lifecycle API", () => {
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

  it("persists an idempotent DAG, queues only root tasks, and cancels safely", async () => {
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
        { key: "foundation", name: "Foundation", sequence: 1, requiredGate: false }
      ],
      tasks: [
        { key: "spec", stageKey: "foundation", title: "Finalize specification" },
        { key: "api", stageKey: "foundation", title: "Implement API" },
        { key: "test", stageKey: "foundation", title: "Run tests" }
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

    const detail = await app!.inject({
      method: "GET",
      url: `/projects/${projectId}/workflows/${runId}`,
      headers: { cookie: cookies }
    });
    expect(detail.statusCode).toBe(200);
    expect(detail.json().tasks.find((task: { taskKey: string }) => task.taskKey === "spec").status).toBe("ready");
    expect(detail.json().tasks.find((task: { taskKey: string }) => task.taskKey === "api").status).toBe("pending");
    expect(detail.json().dependencies).toHaveLength(2);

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

    const cancelled = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/workflows/${runId}/cancel`,
      headers: { cookie: cookies, "x-csrf-token": session.csrfToken }
    });
    expect(cancelled.statusCode).toBe(200);
    expect(cancelled.json().status).toBe("cancelled");
  });
});
