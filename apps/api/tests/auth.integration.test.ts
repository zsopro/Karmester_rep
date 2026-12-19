import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, tenants, users } from "@karmester/database";
import { createServer } from "../src/server.js";

const connectionString = process.env.DATABASE_URL;
const database = connectionString ? createDatabase(connectionString) : undefined;
const app = database ? createServer({ database, secureCookies: false }) : undefined;

function cookieHeader(response: { headers: Record<string, string | string[] | undefined> }): string {
  const setCookieHeader = response.headers["set-cookie"];
  return (Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader])
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.split(";")[0])
    .join("; ");
}

describe.skipIf(!database || !app)("authentication and tenant membership lifecycle", () => {
  const ownerEmail = `owner-${randomUUID()}@example.test`;
  const memberEmail = `member-${randomUUID()}@example.test`;
  const password = "correct horse battery staple";
  const ownerSlug = `owner-tenant-${randomUUID()}`;
  const memberSlug = `member-tenant-${randomUUID()}`;
  const tenantIds: string[] = [];

  beforeAll(async () => {
    await app!.ready();
  });

  afterAll(async () => {
    for (const tenantId of tenantIds) {
      await database!.withTenantScope(tenantId, async (scopedDb) => {
        await scopedDb.delete(tenants).where(eq(tenants.id, tenantId));
      });
    }
    await database!.db.delete(users).where(inArray(users.email, [ownerEmail, memberEmail]));
    await app!.close();
    await database!.close();
  });

  it("registers, restores, and revokes sessions and enforces tenant membership permissions", async () => {
    const ownerRegistration = await app!.inject({
      method: "POST",
      url: "/auth/register",
      payload: {
        email: ownerEmail,
        password,
        tenantName: "Owner Integration Workspace",
        tenantSlug: ownerSlug
      }
    });

    expect(ownerRegistration.statusCode).toBe(201);
    const ownerSession = ownerRegistration.json();
    const ownerTenantId = ownerSession.user.tenantId as string;
    tenantIds.push(ownerTenantId);
    const ownerCookies = cookieHeader(ownerRegistration);
    expect(ownerSession.user.role).toBe("owner");

    const memberRegistration = await app!.inject({
      method: "POST",
      url: "/auth/register",
      payload: {
        email: memberEmail,
        password,
        tenantName: "Member Personal Workspace",
        tenantSlug: memberSlug
      }
    });

    expect(memberRegistration.statusCode).toBe(201);
    const memberTenantId = memberRegistration.json().user.tenantId as string;
    tenantIds.push(memberTenantId);

    const invite = await app!.inject({
      method: "POST",
      url: "/auth/members",
      headers: {
        cookie: ownerCookies,
        "x-csrf-token": ownerSession.csrfToken
      },
      payload: { email: memberEmail, role: "developer" }
    });
    expect(invite.statusCode).toBe(201);
    expect(invite.json().role).toBe("developer");

    const ownerMembers = await app!.inject({
      method: "GET",
      url: "/auth/members",
      headers: { cookie: ownerCookies }
    });
    expect(ownerMembers.statusCode).toBe(200);
    expect(ownerMembers.json()).toHaveLength(2);

    const changedRole = await app!.inject({
      method: "PATCH",
      url: `/auth/members/${invite.json().userId}/role`,
      headers: {
        cookie: ownerCookies,
        "x-csrf-token": ownerSession.csrfToken
      },
      payload: { role: "viewer" }
    });
    expect(changedRole.statusCode).toBe(204);

    const afterRoleChange = await app!.inject({
      method: "GET",
      url: "/auth/members",
      headers: { cookie: ownerCookies }
    });
    expect(afterRoleChange.json().find((member: { email: string }) => member.email === memberEmail).role)
      .toBe("viewer");

    const memberTenantLogin = await app!.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: memberEmail, password, tenantId: memberTenantId }
    });
    expect(memberTenantLogin.statusCode).toBe(200);
    const memberTenantCookies = cookieHeader(memberTenantLogin);

    const isolatedMembers = await app!.inject({
      method: "GET",
      url: "/auth/members",
      headers: { cookie: memberTenantCookies }
    });
    expect(isolatedMembers.statusCode).toBe(200);
    expect(isolatedMembers.json()).toHaveLength(1);
    expect(isolatedMembers.json()[0].email).toBe(memberEmail);

    const memberOwnerTenantLogin = await app!.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: memberEmail, password, tenantId: ownerTenantId }
    });
    expect(memberOwnerTenantLogin.statusCode).toBe(200);
    const memberOwnerCookies = cookieHeader(memberOwnerTenantLogin);
    const memberOwnerSession = memberOwnerTenantLogin.json();

    const deniedInvite = await app!.inject({
      method: "POST",
      url: "/auth/members",
      headers: {
        cookie: memberOwnerCookies,
        "x-csrf-token": memberOwnerSession.csrfToken
      },
      payload: { email: ownerEmail, role: "viewer" }
    });
    expect(deniedInvite.statusCode).toBe(403);

    const me = await app!.inject({
      method: "GET",
      url: "/auth/me",
      headers: { cookie: ownerCookies }
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.tenantId).toBe(ownerTenantId);

    const deniedLogout = await app!.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { cookie: ownerCookies }
    });
    expect(deniedLogout.statusCode).toBe(403);

    const logout = await app!.inject({
      method: "POST",
      url: "/auth/logout",
      headers: {
        cookie: ownerCookies,
        "x-csrf-token": ownerSession.csrfToken
      }
    });
    expect(logout.statusCode).toBe(204);

    const afterLogout = await app!.inject({
      method: "GET",
      url: "/auth/me",
      headers: { cookie: ownerCookies }
    });
    expect(afterLogout.statusCode).toBe(401);

    const removed = await app!.inject({
      method: "DELETE",
      url: `/auth/members/${invite.json().userId}`,
      headers: {
        cookie: ownerCookies,
        "x-csrf-token": ownerSession.csrfToken
      }
    });
    expect(removed.statusCode).toBe(204);

    const revokedMemberSession = await app!.inject({
      method: "GET",
      url: "/auth/me",
      headers: { cookie: memberOwnerCookies }
    });
    expect(revokedMemberSession.statusCode).toBe(401);

    const [persistedUser] = await database!.db
      .select()
      .from(users)
      .where(eq(users.email, ownerEmail))
      .limit(1);
    expect(persistedUser.passwordHash).not.toContain(password);
  });
});
