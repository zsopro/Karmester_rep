import { randomUUID } from "node:crypto";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import {
  and,
  eq,
  gt,
  isNull
} from "drizzle-orm";
import type {
  FastifyPluginAsync,
  FastifyReply,
  FastifyRequest,
  preHandlerHookHandler
} from "fastify";
import {
  auditEvents,
  memberships,
  sessions,
  tenants,
  users,
  type DatabaseRuntime
} from "@karmester/database";
import {
  authSessionResponseSchema,
  loginRequestSchema,
  registerRequestSchema,
  inviteMemberRequestSchema,
  changeMemberRoleRequestSchema
} from "@karmester/contracts";
import { hashPassword, verifyPassword } from "./password.js";
import { createOpaqueToken, hashOpaqueToken, safeHashEqual } from "./token.js";
import "./context.js";
import type { AuthContext } from "./context.js";
import { canAssignRole, canManageMember, requirePermission } from "./policy.js";

const SESSION_COOKIE = "karmester_session";
const CSRF_COOKIE = "karmester_csrf";
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

interface AuthPluginOptions {
  database: DatabaseRuntime;
  secureCookies: boolean;
}


function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505";
}

function setSessionCookies(
  reply: FastifyReply,
  sessionToken: string,
  csrfToken: string,
  secure: boolean
): void {
  const common = {
    secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS
  };

  reply.setCookie(SESSION_COOKIE, sessionToken, {
    ...common,
    httpOnly: true
  });
  // The CSRF cookie is intentionally readable by same-origin application code.
  // Its server-side hash is stored with the session and checked on mutations.
  reply.setCookie(CSRF_COOKIE, csrfToken, {
    ...common,
    httpOnly: false
  });
}

function clearSessionCookies(
  reply: import("fastify").FastifyReply,
  secure: boolean
): void {
  reply.clearCookie(SESSION_COOKIE, { path: "/", secure, sameSite: "lax" });
  reply.clearCookie(CSRF_COOKIE, { path: "/", secure, sameSite: "lax" });
}

function hasValidCsrf(request: FastifyRequest, auth: AuthContext): boolean {
  const csrfCookie = request.cookies[CSRF_COOKIE];
  const csrfHeader = request.headers["x-csrf-token"];

  return Boolean(
    csrfCookie &&
    typeof csrfHeader === "string" &&
    safeHashEqual(auth.csrfTokenHash, hashOpaqueToken(csrfCookie)) &&
    safeHashEqual(auth.csrfTokenHash, hashOpaqueToken(csrfHeader))
  );
}

export const authRoutes: FastifyPluginAsync<AuthPluginOptions> = async (app, options) => {
  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  app.decorateRequest("auth", null);

  const authenticate: preHandlerHookHandler = async (request, reply) => {
    const rawToken = request.cookies[SESSION_COOKIE];
    if (!rawToken) {
      return reply.code(401).send({ error: "unauthorized" });
    }

    const [session] = await options.database.db
      .select()
      .from(sessions)
      .where(and(
        eq(sessions.tokenHash, hashOpaqueToken(rawToken)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date())
      ))
      .limit(1);

    if (!session) {
      clearSessionCookies(reply, options.secureCookies);
      return reply.code(401).send({ error: "unauthorized" });
    }

    // Membership and tenant reads are performed only after the session's
    // tenant ID is known, inside the transaction-local RLS context.
    const [identity] = await options.database.withTenantScope(
      session.tenantId,
      (scopedDb) => scopedDb
        .select({
          userId: users.id,
          email: users.email,
          tenantId: tenants.id,
          tenantName: tenants.name,
          role: memberships.role
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
        .where(and(
          eq(memberships.userId, session.userId),
          eq(memberships.tenantId, session.tenantId)
        ))
        .limit(1)
    );

    if (!identity) {
      return reply.code(401).send({ error: "unauthorized" });
    }

    request.auth = {
      sessionId: session.id,
      userId: identity.userId,
      tenantId: identity.tenantId,
      tenantName: identity.tenantName,
      email: identity.email,
      role: identity.role,
      csrfTokenHash: session.csrfTokenHash
    };
  };

  app.post("/register", {
    config: { rateLimit: { max: 5, timeWindow: "1 minute" } }
  }, async (request, reply) => {
    const parsed = registerRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_request" });
    }

    const input = parsed.data;
    const userId = randomUUID();
    const tenantId = randomUUID();
    const sessionToken = createOpaqueToken();
    const csrfToken = createOpaqueToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);

    try {
      await options.database.withTenantScope(tenantId, async (scopedDb) => {
        await scopedDb.insert(tenants).values({
          id: tenantId,
          name: input.tenantName,
          slug: input.tenantSlug
        });
        await scopedDb.insert(users).values({
          id: userId,
          email: input.email,
          passwordHash: await hashPassword(input.password)
        });
        await scopedDb.insert(memberships).values({
          tenantId,
          userId,
          role: "owner"
        });
        await scopedDb.insert(sessions).values({
          userId,
          tenantId,
          tokenHash: hashOpaqueToken(sessionToken),
          csrfTokenHash: hashOpaqueToken(csrfToken),
          expiresAt
        });
        await scopedDb.insert(auditEvents).values({
          tenantId,
          actorUserId: userId,
          action: "auth.registration.completed",
          targetType: "tenant",
          targetId: tenantId
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return reply.code(409).send({ error: "account_or_tenant_already_exists" });
      }
      throw error;
    }

    const response = authSessionResponseSchema.parse({
      user: {
        id: userId,
        email: input.email,
        tenantId,
        tenantName: input.tenantName,
        role: "owner"
      },
      csrfToken
    });

    setSessionCookies(reply, sessionToken, csrfToken, options.secureCookies);
    return reply.code(201).send(response);
  });

  app.post("/login", {
    config: { rateLimit: { max: 5, timeWindow: "1 minute" } }
  }, async (request, reply) => {
    const parsed = loginRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid_request" });
    }

    const input = parsed.data;
    const [user] = await options.database.db
      .select()
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);

    // Keep the response identical for an unknown account and a wrong password.
    if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
      return reply.code(401).send({ error: "invalid_credentials" });
    }

    const [membership] = await options.database.withTenantScope(
      input.tenantId,
      (scopedDb) => scopedDb
        .select({
          tenantId: tenants.id,
          tenantName: tenants.name,
          role: memberships.role
        })
        .from(memberships)
        .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
        .where(and(
          eq(memberships.userId, user.id),
          eq(memberships.tenantId, input.tenantId)
        ))
        .limit(1)
    );

    if (!membership) {
      return reply.code(401).send({ error: "invalid_credentials" });
    }

    const sessionToken = createOpaqueToken();
    const csrfToken = createOpaqueToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);

    await options.database.withTenantScope(input.tenantId, async (scopedDb) => {
      await scopedDb.insert(sessions).values({
        userId: user.id,
        tenantId: input.tenantId,
        tokenHash: hashOpaqueToken(sessionToken),
        csrfTokenHash: hashOpaqueToken(csrfToken),
        expiresAt
      });
      await scopedDb.insert(auditEvents).values({
        tenantId: input.tenantId,
        actorUserId: user.id,
        action: "auth.login.completed",
        targetType: "user",
        targetId: user.id
      });
    });

    const response = authSessionResponseSchema.parse({
      user: {
        id: user.id,
        email: user.email,
        tenantId: membership.tenantId,
        tenantName: membership.tenantName,
        role: membership.role
      },
      csrfToken
    });

    setSessionCookies(reply, sessionToken, csrfToken, options.secureCookies);
    return reply.code(200).send(response);
  });

  app.get("/members", {
    preHandler: [authenticate, requirePermission("members:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });

    return options.database.withTenantScope(auth.tenantId, (scopedDb) =>
      scopedDb
        .select({
          userId: users.id,
          email: users.email,
          role: memberships.role,
          joinedAt: memberships.createdAt
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(eq(memberships.tenantId, auth.tenantId))
    );
  });

  app.post("/members", {
    preHandler: [authenticate, requirePermission("members:invite")],
    config: { rateLimit: { max: 20, timeWindow: "1 minute" } }
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });

    if (!hasValidCsrf(request, auth)) {
      return reply.code(403).send({ error: "csrf_validation_failed" });
    }

    const parsed = inviteMemberRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    if (!canAssignRole(auth.role, parsed.data.role)) {
      return reply.code(403).send({ error: "role_assignment_denied" });
    }

    const [targetUser] = await options.database.db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.email, parsed.data.email))
      .limit(1);

    if (!targetUser) return reply.code(404).send({ error: "user_not_found" });

    try {
      const membership = await options.database.withTenantScope(auth.tenantId, async (scopedDb) => {
        const [existing] = await scopedDb
          .select({ id: memberships.id })
          .from(memberships)
          .where(and(
            eq(memberships.tenantId, auth.tenantId),
            eq(memberships.userId, targetUser.id)
          ))
          .limit(1);

        if (existing) return null;

        const [created] = await scopedDb.insert(memberships).values({
          tenantId: auth.tenantId,
          userId: targetUser.id,
          role: parsed.data.role
        }).returning({
          userId: memberships.userId,
          role: memberships.role
        });

        await scopedDb.insert(auditEvents).values({
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          action: "tenant.member.invited",
          targetType: "user",
          targetId: targetUser.id,
          metadata: { role: parsed.data.role }
        });

        return created;
      });

      if (!membership) return reply.code(409).send({ error: "membership_already_exists" });
      return reply.code(201).send({
        userId: membership.userId,
        email: targetUser.email,
        role: membership.role
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return reply.code(409).send({ error: "membership_already_exists" });
      }
      throw error;
    }
  });

  app.patch<{ Params: { userId: string } }>("/members/:userId/role", {
    preHandler: [authenticate, requirePermission("members:manage")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!hasValidCsrf(request, auth)) {
    if (!isUuid(request.params.userId)) return reply.code(400).send({ error: "invalid_user_id" });
      return reply.code(403).send({ error: "csrf_validation_failed" });
    }

    const parsed = changeMemberRoleRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_request" });
    if (!canAssignRole(auth.role, parsed.data.role)) {
      return reply.code(403).send({ error: "role_assignment_denied" });
    }

    const result = await options.database.withTenantScope(auth.tenantId, async (scopedDb) => {
      const [target] = await scopedDb
        .select({ userId: memberships.userId, role: memberships.role })
        .from(memberships)
        .where(and(
          eq(memberships.tenantId, auth.tenantId),
          eq(memberships.userId, request.params.userId)
        ))
        .limit(1);

      if (!target) return "not_found" as const;
      if (target.role === "owner") return "owner_protected" as const;

      await scopedDb.update(memberships)
        .set({ role: parsed.data.role })
        .where(and(
          eq(memberships.tenantId, auth.tenantId),
          eq(memberships.userId, target.userId)
        ));
      await scopedDb.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "tenant.member.role_changed",
        targetType: "user",
        targetId: target.userId,
        metadata: { previousRole: target.role, newRole: parsed.data.role }
      });
      return "updated" as const;
    });

    if (result === "not_found") return reply.code(404).send({ error: "member_not_found" });
    if (result === "owner_protected") return reply.code(409).send({ error: "owner_transfer_required" });
    return reply.code(204).send();
  });

  app.delete<{ Params: { userId: string } }>("/members/:userId", {
    preHandler: [authenticate, requirePermission("members:manage")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!hasValidCsrf(request, auth)) {
    if (!isUuid(request.params.userId)) return reply.code(400).send({ error: "invalid_user_id" });
      return reply.code(403).send({ error: "csrf_validation_failed" });
    }

    const result = await options.database.withTenantScope(auth.tenantId, async (scopedDb) => {
      const [target] = await scopedDb
        .select({ userId: memberships.userId, role: memberships.role })
        .from(memberships)
        .where(and(
          eq(memberships.tenantId, auth.tenantId),
          eq(memberships.userId, request.params.userId)
        ))
        .limit(1);

      if (!target) return "not_found" as const;
      if (!canManageMember(auth.role, target.role)) return "forbidden" as const;

      // Revoke all sessions for this tenant membership before removing access.
      await scopedDb.update(sessions)
        .set({ revokedAt: new Date() })
        .where(and(
          eq(sessions.tenantId, auth.tenantId),
          eq(sessions.userId, target.userId),
          isNull(sessions.revokedAt)
        ));
      await scopedDb.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "tenant.member.removed",
        targetType: "user",
        targetId: target.userId
      });
      await scopedDb.delete(memberships)
        .where(and(
          eq(memberships.tenantId, auth.tenantId),
          eq(memberships.userId, target.userId)
        ));
      return "removed" as const;
    });

    if (result === "not_found") return reply.code(404).send({ error: "member_not_found" });
    if (result === "forbidden") return reply.code(403).send({ error: "member_removal_denied" });
    return reply.code(204).send();
  });

  app.get("/me", { preHandler: authenticate }, async (request, reply) => {
    if (!request.auth) return reply.code(401).send({ error: "unauthorized" });

    const csrfToken = request.cookies[CSRF_COOKIE];
    if (!csrfToken || !safeHashEqual(
      request.auth.csrfTokenHash,
      hashOpaqueToken(csrfToken)
    )) {
      return reply.code(401).send({ error: "session_refresh_required" });
    }

    return authSessionResponseSchema.parse({
      user: {
        id: request.auth.userId,
        email: request.auth.email,
        tenantId: request.auth.tenantId,
        tenantName: request.auth.tenantName,
        role: request.auth.role
      },
      csrfToken
    });
  });

  app.post("/logout", { preHandler: authenticate }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });

    if (!hasValidCsrf(request, auth)) {
      return reply.code(403).send({ error: "csrf_validation_failed" });
    }

    await options.database.withTenantScope(auth.tenantId, async (scopedDb) => {
      await scopedDb.update(sessions)
        .set({ revokedAt: new Date() })
        .where(eq(sessions.id, auth.sessionId));
      await scopedDb.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "auth.logout.completed",
        targetType: "session",
        targetId: auth.sessionId
      });
    });

    clearSessionCookies(reply, options.secureCookies);
    return reply.code(204).send();
  });
};
