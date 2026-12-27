import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, discoveryQuestions, memberships, projects, readinessCheckRecords, tenants, users } from "../src/index.js";

const connectionString = process.env.DATABASE_URL;
const database = connectionString ? createDatabase(connectionString) : undefined;

describe.skipIf(!database)("PostgreSQL tenant row-level security", () => {
  const tenantA = randomUUID();
  const tenantB = randomUUID();
  const userId = randomUUID();
  const projectA = randomUUID();
  const projectB = randomUUID();

  beforeAll(async () => {
    if (!database) return;

    await database.db.insert(users).values({
      id: userId,
      email: `rls-${userId}@example.test`,
      passwordHash: "test-only-not-a-real-password-hash"
    });

    for (const [id, name, slug] of [
      [tenantA, "Tenant A", `tenant-a-${tenantA}`],
      [tenantB, "Tenant B", `tenant-b-${tenantB}`]
    ] as const) {
      await database.withTenantScope(id, async (scopedDb) => {
        await scopedDb.insert(tenants).values({ id, name, slug });
        await scopedDb.insert(memberships).values({
          tenantId: id,
          userId,
          role: "owner"
        });
        await scopedDb.insert(projects).values({
          id: id === tenantA ? projectA : projectB,
          tenantId: id,
          name: `RLS Project ${name}`,
          slug: `rls-project-${id}`,
          createdBy: userId
        });
      });
    }
    await database.withTenantScope(tenantA, async (scopedDb) => {
      await scopedDb.insert(discoveryQuestions).values({
        tenantId: tenantA, projectId: projectA, questionKey: "rls-question",
        prompt: "RLS question", rationale: "RLS test",
        options: [{ id: "a", label: "A" }, { id: "b", label: "B" }],
        affectedTaskIds: [],
        source: { kind: "manual", sourceId: "rls-test", capturedAt: new Date().toISOString() }
      });
      await scopedDb.insert(readinessCheckRecords).values({
        tenantId: tenantA, projectId: projectA, checkKey: "rls-check",
        title: "RLS check", severity: "critical"
      });
    });
  });

  afterAll(async () => {
    if (!database) return;

    for (const tenantId of [tenantA, tenantB]) {
      await database.withTenantScope(tenantId, async (scopedDb) => {
        await scopedDb.delete(tenants).where(eq(tenants.id, tenantId));
      });
    }
    await database.db.delete(users).where(eq(users.id, userId));
    await database.close();
  });

  it("does not expose tenant rows without an explicit tenant context", async () => {
    const rows = await database!.db.select().from(memberships);
    const questions = await database!.db.select().from(discoveryQuestions);
    const checks = await database!.db.select().from(readinessCheckRecords);
    expect(rows).toHaveLength(0);
    expect(questions).toHaveLength(0);
    expect(checks).toHaveLength(0);
  });

  it("isolates discovery and readiness records to their owning tenant", async () => {
    const questionsA = await database!.withTenantScope(tenantA, (db) => db.select().from(discoveryQuestions));
    const questionsB = await database!.withTenantScope(tenantB, (db) => db.select().from(discoveryQuestions));
    const checksA = await database!.withTenantScope(tenantA, (db) => db.select().from(readinessCheckRecords));
    expect(questionsA.map((row) => row.projectId)).toEqual([projectA]);
    expect(questionsB).toHaveLength(0);
    expect(checksA.map((row) => row.projectId)).toEqual([projectA]);
    await expect(database!.withTenantScope(tenantA, async (db) => {
      await db.insert(discoveryQuestions).values({
        tenantId: tenantB, projectId: projectB, questionKey: "cross-tenant",
        prompt: "Invalid", rationale: "Must be rejected",
        options: [], affectedTaskIds: [],
        source: { kind: "manual", sourceId: "rls", capturedAt: new Date().toISOString() }
      });
    })).rejects.toThrow();
  });

  it("exposes only the selected tenant's memberships", async () => {
    const rowsA = await database!.withTenantScope(tenantA, (scopedDb) =>
      scopedDb.select().from(memberships)
    );
    const rowsB = await database!.withTenantScope(tenantB, (scopedDb) =>
      scopedDb.select().from(memberships)
    );

    expect(rowsA.map((row) => row.tenantId)).toEqual([tenantA]);
    expect(rowsB.map((row) => row.tenantId)).toEqual([tenantB]);
  });

  it("rejects cross-tenant writes even when application code supplies another tenant ID", async () => {
    await expect(database!.withTenantScope(tenantA, async (scopedDb) => {
      await scopedDb.insert(memberships).values({
        tenantId: tenantB,
        userId,
        role: "viewer"
      });
    })).rejects.toThrow();
  });
});
