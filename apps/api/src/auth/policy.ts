import type { preHandlerHookHandler } from "fastify";
import type { AuthContext, TenantRole } from "./context.js";

export type Permission =
  | "tenant:read"
  | "tenant:manage"
  | "members:read"
  | "members:invite"
  | "members:manage"
  | "project:read"
  | "project:write"
  | "repository:read"
  | "repository:write"
  | "audit:read"
  | "billing:read"
  | "billing:manage"
  | "specification:approve"
  | "workflow:approve"
  | "credentials:manage"
  | "agents:manage";

/**
 * Server-owned role grants. The client never submits an authoritative role;
 * every permission decision is derived from the membership loaded under RLS.
 */
const ROLE_PERMISSIONS: Record<TenantRole, ReadonlySet<Permission>> = {
  owner: new Set([
    "tenant:read", "tenant:manage",
    "members:read", "members:invite", "members:manage",
    "project:read", "project:write",
    "repository:read", "repository:write",
    "audit:read", "billing:read", "billing:manage", "specification:approve", "workflow:approve", "credentials:manage", "agents:manage"
  ]),
  admin: new Set([
    "tenant:read", "tenant:manage",
    "members:read", "members:invite", "members:manage",
    "project:read", "project:write",
    "repository:read", "repository:write",
    "audit:read", "billing:read", "specification:approve", "workflow:approve", "credentials:manage", "agents:manage"
  ]),
  developer: new Set([
    "tenant:read", "members:read",
    "project:read", "project:write",
    "repository:read", "repository:write"
  ]),
  viewer: new Set([
    "tenant:read", "members:read",
    "project:read", "repository:read"
  ])
};

export function hasPermission(role: TenantRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

/**
 * Owners may assign admin/developer/viewer. Admins may only assign
 * developer/viewer. No one can create a second owner through the invite flow;
 * ownership transfer is a separate audited operation.
 */
export function canAssignRole(actor: TenantRole, target: TenantRole): boolean {
  if (actor === "owner") return target === "admin" || target === "developer" || target === "viewer";
  if (actor === "admin") return target === "developer" || target === "viewer";
  return false;
}

export function requirePermission(permission: Permission): preHandlerHookHandler {
  return async (request, reply) => {
    const auth: AuthContext | null = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!hasPermission(auth.role, permission)) {
      return reply.code(403).send({ error: "permission_denied" });
    }
  };
}

/** Admins may manage ordinary members; owner membership is protected. */
export function canManageMember(actor: TenantRole, target: TenantRole): boolean {
  if (target === "owner") return false;
  if (actor === "owner") return true;
  if (actor === "admin") return target === "developer" || target === "viewer";
  return false;
}
