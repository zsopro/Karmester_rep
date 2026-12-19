import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, tenants, users } from "@karmester/database";
import { createServer } from "../src/server.js";

const connectionString = process.env.DATABASE_URL;
const database = connectionString ? createDatabase(connectionString) : undefined;
const app = database ? createServer({ database, secureCookies: false }) : undefined;

describe.skipIf(!database || !app)("authentication lifecycle", () => {
  const email = `auth-${randomUUID()}@example.test`;
  const password = "correct horse battery staple";
  const tenantSlug = `auth-test-${randomUUID()}`;
  let tenantId: string | undefined;

  beforeAll(async () => {
    await app!.ready();
  });

  afterAll(async () => {
    if (tenantId) {
      await database!.withTenantScope(tenantId, async (scopedDb) => {
        await scopedDb.delete(tenants).where(eq(tenants.id, tenantId!));
      });
    }
    await app!.close();
    await database!.close();
  });

  it("registers, restores, and revokes a tenant-bound session with CSRF protection", async () => {
    const registration = await app!.inject({
      method: "POST",
      url: "/auth/register",
      payload: {
        email,
        password,
        tenantName: "Integration Test Workspace",
        tenantSlug
      }
    });

    expect(registration.statusCode).toBe(201);
    const registered = registration.json();
    tenantId = registered.user.tenantId;
    expect(registered.user.email).toBe(email);
    expect(registered.user.role).toBe("owner");
    expect(registered.csrfToken).toBeTruthy();

    const setCookieHeader = registration.headers["set-cookie"];
    const cookieHeader = (Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader])
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.split(";")[0])
      .join("; ");
    expect(cookieHeader).toContain("karmester_session=");
    expect(cookieHeader).toContain("karmester_csrf=");

    const me = await app!.inject({
      method: "GET",
      url: "/auth/me",
      headers: { cookie: cookieHeader }
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.tenantId).toBe(tenantId);

    const deniedLogout = await app!.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { cookie: cookieHeader }
    });
    expect(deniedLogout.statusCode).toBe(403);

    const logout = await app!.inject({
      method: "POST",
      url: "/auth/logout",
      headers: {
        cookie: cookieHeader,
        "x-csrf-token": registered.csrfToken
      }
    });
    expect(logout.statusCode).toBe(204);

    const afterLogout = await app!.inject({
      method: "GET",
      url: "/auth/me",
      headers: { cookie: cookieHeader }
    });
    expect(afterLogout.statusCode).toBe(401);

    const login = await app!.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email, password, tenantId }
    });
    expect(login.statusCode).toBe(200);
    expect(login.json().user.tenantId).toBe(tenantId);

    const [persistedUser] = await database!.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    expect(persistedUser.passwordHash).not.toContain(password);
  });
});
