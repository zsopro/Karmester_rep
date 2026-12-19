import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, memberships, tenants, users } from "../src/index.js";

const connectionString = process.env.DATABASE_URL;
const database = connectionString ? createDatabase(connectionString) : undefined;

describe.skipIf(!database)("PostgreSQL tenant row-level security", () => {
  const tenantA = randomUUID();
  const tenantB = randomUUID();
  const userId = randomUUID();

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
      });
    }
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
    expect(rows).toHaveLength(0);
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
