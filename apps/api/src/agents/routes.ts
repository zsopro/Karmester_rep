import { and, desc, eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import {
  createAgentProfileRequestSchema,
  updateAgentProfileRequestSchema
} from "@karmester/contracts";
import {
  agentProfiles,
  agentRuns,
  auditEvents,
  type DatabaseRuntime
} from "@karmester/database";
import { createAuthenticate, hasValidCsrf } from "../auth/guards.js";
import { requirePermission } from "../auth/policy.js";
import "../auth/context.js";

interface AgentRoutesOptions {
  database: DatabaseRuntime;
  secureCookies: boolean;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function csrfFailure(reply: import("fastify").FastifyReply) {
  return reply.code(403).send({ error: "csrf_validation_failed" });
}

export const agentRoutes: FastifyPluginAsync<AgentRoutesOptions> = async (app, options) => {
  app.decorateRequest("auth", null);
  const authenticate = createAuthenticate(options.database, options.secureCookies);

  app.get("/profiles", {
    preHandler: [authenticate, requirePermission("agents:manage")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    return options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(agentProfiles)
        .where(eq(agentProfiles.tenantId, auth.tenantId))
        .orderBy(agentProfiles.profileKey)
    );
  });

  app.post("/profiles", {
    preHandler: [authenticate, requirePermission("agents:manage")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = createAgentProfileRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_agent_profile" });

    const input = parsed.data;
    const [profile] = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [created] = await db.insert(agentProfiles).values({
        tenantId: auth.tenantId,
        profileKey: input.profileKey,
        name: input.name,
        description: input.description,
        capabilities: input.capabilities,
        allowedTools: input.allowedTools,
        permissionScopes: input.permissionScopes,
        allowedProviders: input.allowedProviders,
        contextBudgetTokens: input.contextBudgetTokens,
        outputTokens: input.outputTokens,
        maxEstimatedCostMicros: input.maxEstimatedCostMicros,
        maxParallelTasks: input.maxParallelTasks,
        requireStructuredOutput: input.requireStructuredOutput,
        allowSideEffects: input.allowSideEffects,
        enabled: input.enabled,
        createdBy: auth.userId
      }).returning();

      if (created) {
        await db.insert(auditEvents).values({
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          action: "agent.profile.created",
          targetType: "agent_profile",
          targetId: created.id,
          metadata: { profileKey: created.profileKey, allowedTools: created.allowedTools }
        });
      }
      return [created];
    });

    if (!profile) return reply.code(409).send({ error: "agent_profile_conflict" });
    return reply.code(201).send(profile);
  });

  app.patch<{ Params: { profileId: string } }>("/profiles/:profileId", {
    preHandler: [authenticate, requirePermission("agents:manage")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.profileId)) return reply.code(400).send({ error: "invalid_profile_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = updateAgentProfileRequestSchema.safeParse(request.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return reply.code(400).send({ error: "invalid_agent_profile_update" });
    }

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [updated] = await db.update(agentProfiles).set({
        ...parsed.data,
        updatedAt: new Date()
      }).where(and(
        eq(agentProfiles.id, request.params.profileId),
        eq(agentProfiles.tenantId, auth.tenantId)
      )).returning();

      if (updated) {
        await db.insert(auditEvents).values({
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          action: "agent.profile.updated",
          targetType: "agent_profile",
          targetId: updated.id,
          metadata: { changedFields: Object.keys(parsed.data) }
        });
      }
      return updated ?? null;
    });

    if (!result) return reply.code(404).send({ error: "agent_profile_not_found" });
    return result;
  });

  app.get<{ Params: { projectId: string } }>("/projects/:projectId/runs", {
    preHandler: [authenticate, requirePermission("project:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });

    return options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(agentRuns).where(and(
        eq(agentRuns.tenantId, auth.tenantId),
        eq(agentRuns.projectId, request.params.projectId)
      )).orderBy(desc(agentRuns.createdAt))
    );
  });
};
