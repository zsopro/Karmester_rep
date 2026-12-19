import { and, eq, gt, isNull } from "drizzle-orm";
import type { FastifyReply, preHandlerHookHandler } from "fastify";
import {
  memberships,
  sessions,
  tenants,
  users,
  type DatabaseRuntime
} from "@karmester/database";
import type { AuthContext } from "./context.js";
import { hashOpaqueToken, safeHashEqual } from "./token.js";

export const SESSION_COOKIE = "karmester_session";
export const CSRF_COOKIE = "karmester_csrf";

export function clearSessionCookies(reply: FastifyReply, secure: boolean): void {
  reply.clearCookie(SESSION_COOKIE, { path: "/", secure, sameSite: "lax" });
  reply.clearCookie(CSRF_COOKIE, { path: "/", secure, sameSite: "lax" });
}

export function hasValidCsrf(request: import("fastify").FastifyRequest, auth: AuthContext): boolean {
  const csrfCookie = request.cookies[CSRF_COOKIE];
  const csrfHeader = request.headers["x-csrf-token"];

  return Boolean(
    csrfCookie &&
    typeof csrfHeader === "string" &&
    safeHashEqual(auth.csrfTokenHash, hashOpaqueToken(csrfCookie)) &&
    safeHashEqual(auth.csrfTokenHash, hashOpaqueToken(csrfHeader))
  );
}

/**
 * Resolves the opaque cookie to a live session, then re-reads the membership
 * under PostgreSQL RLS on every request. This makes role changes and membership
 * revocation effective immediately rather than trusting stale cookie claims.
 */
export function createAuthenticate(
  database: DatabaseRuntime,
  secureCookies: boolean
): preHandlerHookHandler {
  return async (request, reply) => {
    const rawToken = request.cookies[SESSION_COOKIE];
    if (!rawToken) return reply.code(401).send({ error: "unauthorized" });

    const [session] = await database.db
      .select()
      .from(sessions)
      .where(and(
        eq(sessions.tokenHash, hashOpaqueToken(rawToken)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date())
      ))
      .limit(1);

    if (!session) {
      clearSessionCookies(reply, secureCookies);
      return reply.code(401).send({ error: "unauthorized" });
    }

    const [identity] = await database.withTenantScope(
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
      clearSessionCookies(reply, secureCookies);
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
}
