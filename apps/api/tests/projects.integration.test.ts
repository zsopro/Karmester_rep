import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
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

describe.skipIf(!database || !app)("project memory and specification API", () => {
  const email = `project-${randomUUID()}@example.test`;
  const password = "correct horse battery staple";
  const slugs = [`project-test-${randomUUID()}`, `other-tenant-${randomUUID()}`];
  const tenantIds: string[] = [];
  const extraEmails: string[] = [];

  beforeAll(async () => {
    await app!.ready();
  });

  afterAll(async () => {
    for (const tenantId of tenantIds) {
      await database!.withTenantScope(tenantId, async (db) => {
        await db.delete(tenants).where(eq(tenants.id, tenantId));
      });
    }
    await database!.db.delete(users).where(inArray(users.email, [email, ...extraEmails]));
    await app!.close();
    await database!.close();
  });

  it("keeps project sources, proposed knowledge, approved specifications and focus state tenant-scoped", async () => {
    const firstRegistration = await app!.inject({
      method: "POST",
      url: "/auth/register",
      payload: {
        email,
        password,
        tenantName: "Project Memory Workspace",
        tenantSlug: slugs[0]
      }
    });
    expect(firstRegistration.statusCode).toBe(201);
    const firstSession = firstRegistration.json();
    const tenantA = firstSession.user.tenantId as string;
    tenantIds.push(tenantA);
    const cookieA = getCookies(firstRegistration);

    const createdProject = await app!.inject({
      method: "POST",
      url: "/projects/",
      headers: { cookie: cookieA, "x-csrf-token": firstSession.csrfToken },
      payload: {
        name: "Karmester Test Project",
        slug: "karmester-test-project",
        description: "Integration fixture"
      }
    });
    expect(createdProject.statusCode).toBe(201);
    const projectId = createdProject.json().id as string;

    const source = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/sources`,
      headers: { cookie: cookieA, "x-csrf-token": firstSession.csrfToken },
      payload: {
        sourceType: "manual",
        title: "Original user note",
        content: "The original source text must remain traceable."
      }
    });
    expect(source.statusCode).toBe(201);
    expect(source.json().contentHash).toMatch(/^[a-f0-9]{64}$/);

    const knowledge = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/knowledge`,
      headers: { cookie: cookieA, "x-csrf-token": firstSession.csrfToken },
      payload: {
        kind: "requirement",
        title: "Keep source provenance",
        content: "Every extracted requirement must point to its source.",
        sourceId: source.json().id,
        confidence: 0.98
      }
    });
    expect(knowledge.statusCode).toBe(201);
    expect(knowledge.json().status).toBe("proposed");

    const decision = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/knowledge/${knowledge.json().id}/decision`,
      headers: { cookie: cookieA, "x-csrf-token": firstSession.csrfToken },
      payload: { status: "accepted" }
    });
    expect(decision.statusCode).toBe(200);
    expect(decision.json().approvedBy).toBe(firstSession.user.id);

    const draft = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/specifications`,
      headers: { cookie: cookieA, "x-csrf-token": firstSession.csrfToken },
      payload: {
        content: {
          product: "Karmester",
          requirements: [{ id: "REQ-001", title: "Versioned master specification" }]
        }
      }
    });
    expect(draft.statusCode).toBe(201);
    expect(draft.json().version).toBe(1);
    expect(draft.json().status).toBe("draft");

    const approval = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/specifications/1/approve`,
      headers: { cookie: cookieA, "x-csrf-token": firstSession.csrfToken }
    });
    expect(approval.statusCode).toBe(204);

    const projectDetails = await app!.inject({
      method: "GET",
      url: `/projects/${projectId}`,
      headers: { cookie: cookieA }
    });
    expect(projectDetails.statusCode).toBe(200);
    expect(projectDetails.json().approvedSpecification.status).toBe("approved");
    expect(projectDetails.json().approvedSpecification.checksum).toMatch(/^[a-f0-9]{64}$/);

    const conversation = await app!.inject({
      method: "POST",
      url: `/projects/${projectId}/conversations`,
      headers: { cookie: cookieA, "x-csrf-token": firstSession.csrfToken },
      payload: { title: "Architecture review", sourceId: source.json().id }
    });
    expect(conversation.statusCode).toBe(201);

    const focus = await app!.inject({
      method: "PUT",
      url: `/projects/${projectId}/focus`,
      headers: { cookie: cookieA, "x-csrf-token": firstSession.csrfToken },
      payload: { status: "parked", currentTopic: "Reviewing architecture", conversationId: conversation.json().id }
    });
    expect(focus.statusCode).toBe(200);
    expect(focus.json().focusStatus).toBe("parked");

    const secondEmail = `other-${randomUUID()}@example.test`;
    extraEmails.push(secondEmail);
    const secondRegistration = await app!.inject({
      method: "POST",
      url: "/auth/register",
      payload: {
        email: secondEmail,
        password,
        tenantName: "Isolated Workspace",
        tenantSlug: slugs[1]
      }
    });
    expect(secondRegistration.statusCode).toBe(201);
    const tenantB = secondRegistration.json().user.tenantId as string;
    tenantIds.push(tenantB);
    const cookieB = getCookies(secondRegistration);

    const otherProjects = await app!.inject({
      method: "GET",
      url: "/projects/",
      headers: { cookie: cookieB }
    });
    expect(otherProjects.statusCode).toBe(200);
    expect(otherProjects.json()).toHaveLength(0);

    const crossTenantProject = await app!.inject({
      method: "GET",
      url: `/projects/${projectId}`,
      headers: { cookie: cookieB }
    });
    expect(crossTenantProject.statusCode).toBe(404);
  });
});
