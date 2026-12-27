import { and, desc, eq, inArray } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import {
  agentProfiles, agentRuns, approvalGates, projects, readinessCheckRecords, workflowRuns, workflowStages, workflowTasks,
  type DatabaseRuntime
} from "@karmester/database";
import { CommandRegistry, buildDashboardSnapshot, evaluateSupervision } from "@karmester/planning";
import { createAuthenticate, hasValidCsrf } from "../auth/guards.js";
import { hasPermission, type Permission } from "../auth/policy.js";
import "../auth/context.js";

interface OperationsOptions { database: DatabaseRuntime; secureCookies: boolean; }
const permissions: Permission[] = [
  "project:read", "project:write", "repository:read", "repository:write",
  "audit:read", "workflow:approve", "agents:manage", "credentials:manage"
];
const commandRegistry = new CommandRegistry();
[
  { id: "project.open", title: "Open project", description: "Open the selected project workspace.",
    category: "project", risk: "READ" as const, requiredPermissions: ["project:read"] },
  { id: "workflow.create", title: "Create workflow", description: "Create a validated workflow plan.",
    category: "workflow", risk: "WRITE" as const, requiredPermissions: ["project:write"], requiresProject: true },
  { id: "workflow.pause", title: "Pause workflow", description: "Pause a workflow and stop new task claims.",
    category: "workflow", risk: "WRITE" as const, requiredPermissions: ["project:write"], requiresProject: true },
  { id: "workflow.cancel", title: "Cancel workflow", description: "Cancel a workflow and its outstanding work.",
    aliases: ["stop workflow"], category: "workflow", risk: "DESTRUCTIVE" as const,
    requiredPermissions: ["project:write"], requiresProject: true },
  { id: "agent.assign", title: "Assign agent", description: "Assign an eligible agent profile to a task.",
    category: "agents", risk: "WRITE" as const, requiredPermissions: ["project:write"], requiresProject: true },
  { id: "project.audit", title: "View audit trail", description: "Inspect project activity and decisions.",
    category: "project", risk: "READ" as const, requiredPermissions: ["audit:read"], requiresProject: true }
].forEach((command) => commandRegistry.register(command));

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function csrfFailure(reply: import("fastify").FastifyReply) {
  return reply.code(403).send({ error: "csrf_validation_failed" });
}

export const operationsRoutes: FastifyPluginAsync<OperationsOptions> = async (app, options) => {
  app.decorateRequest("auth", null);
  const authenticate = createAuthenticate(options.database, options.secureCookies);

  app.get("/commands", { preHandler: [authenticate] }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    const query = typeof request.query === "object" && request.query !== null &&
      "q" in request.query && typeof request.query.q === "string" ? request.query.q.slice(0, 120) : "";
    const actorPermissions = permissions.filter((permission) => hasPermission(auth.role, permission));
    return commandRegistry.list(query).map((command) => ({
      ...command,
      available: command.requiredPermissions.every((permission) => actorPermissions.includes(permission as Permission))
    }));
  });

  app.post("/commands/resolve", { preHandler: [authenticate] }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);
    const body = request.body as Record<string, unknown> | null;
    if (!body || typeof body.command !== "string" || body.command.length > 120 ||
      (body.projectId !== undefined && typeof body.projectId !== "string") ||
      (body.confirmed !== undefined && typeof body.confirmed !== "boolean")) {
      return reply.code(400).send({ error: "invalid_command_resolution_request" });
    }
    if (body.projectId !== undefined && !isUuid(body.projectId)) {
      return reply.code(400).send({ error: "invalid_project_id" });
    }
    const result = commandRegistry.resolve(body.command, {
      permissions: permissions.filter((permission) => hasPermission(auth.role, permission)),
      projectId: body.projectId as string | undefined
    }, body.confirmed === true);
    if (!result) return reply.code(404).send({ error: "command_not_found" });
    // This endpoint is deliberately a policy preview, not a command executor.
    return reply.send({ ...result, executionAvailable: false });
  });

  app.get<{ Params: { projectId: string } }>("/projects/:projectId/supervision", {
    preHandler: [authenticate]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });
    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [project] = await db.select({ id: projects.id, name: projects.name }).from(projects)
        .where(and(eq(projects.id, request.params.projectId), eq(projects.tenantId, auth.tenantId)))
        .limit(1);
      if (!project) return null;
      const [tasks, agents, checks, approvals] = await Promise.all([
        db.select().from(workflowTasks).where(and(
          eq(workflowTasks.tenantId, auth.tenantId), eq(workflowTasks.projectId, project.id)
        )),
        db.select().from(agentRuns).where(and(
          eq(agentRuns.tenantId, auth.tenantId), eq(agentRuns.projectId, project.id),
          inArray(agentRuns.status, ["queued", "running"])
        )),
        db.select().from(readinessCheckRecords).where(and(
          eq(readinessCheckRecords.tenantId, auth.tenantId),
          eq(readinessCheckRecords.projectId, project.id),
          eq(readinessCheckRecords.severity, "critical")
        )),
        db.select().from(approvalGates).where(and(
          eq(approvalGates.tenantId, auth.tenantId),
          eq(approvalGates.projectId, project.id),
          eq(approvalGates.status, "pending")
        ))
      ]);
      const snapshot = {
        projectId: project.id,
        capturedAt: new Date().toISOString(),
        tasks: tasks.map((task) => ({
          id: task.id, status: task.status, updatedAt: task.updatedAt.toISOString()
        })),
        agents: agents.map((agent) => ({
          id: agent.id, status: agent.status, heartbeatAt: agent.heartbeatAt?.toISOString()
        })),
        openCriticalGateIds: checks.filter((check) => check.status === "open").map((check) => check.id),
        pendingApprovalIds: approvals.map((approval) => approval.id)
      };
      return {
        project,
        evaluatedAt: snapshot.capturedAt,
        findings: evaluateSupervision(snapshot, {
          staleTaskMs: 10 * 60_000,
          staleAgentMs: 60_000,
          overdueGraceMs: 0
        })
      };
    });
    if (!result) return reply.code(404).send({ error: "project_not_found" });
    return result;
  });

  app.get<{ Params: { projectId: string } }>("/projects/:projectId/dashboard", {
    preHandler: [authenticate]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [project] = await db.select().from(projects).where(and(
        eq(projects.id, request.params.projectId), eq(projects.tenantId, auth.tenantId)
      )).limit(1);
      if (!project) return null;

      const runs = await db.select().from(workflowRuns).where(and(
        eq(workflowRuns.projectId, project.id), eq(workflowRuns.tenantId, auth.tenantId)
      )).orderBy(desc(workflowRuns.createdAt)).limit(20);
      const tasks = await db.select().from(workflowTasks).where(and(
        eq(workflowTasks.projectId, project.id), eq(workflowTasks.tenantId, auth.tenantId)
      ));
      const stages = await db.select().from(workflowStages).where(and(
        eq(workflowStages.projectId, project.id), eq(workflowStages.tenantId, auth.tenantId)
      ));
      const agentRows = await db.select({
        id: agentRuns.id, status: agentRuns.status, taskId: agentRuns.taskId,
        profileName: agentProfiles.name, workerId: agentRuns.workerId, heartbeatAt: agentRuns.heartbeatAt
      }).from(agentRuns).innerJoin(agentProfiles, eq(agentProfiles.id, agentRuns.agentProfileId))
        .where(and(eq(agentRuns.projectId, project.id), eq(agentRuns.tenantId, auth.tenantId)))
        .orderBy(desc(agentRuns.createdAt)).limit(100);

      const functions = stages.map((stage) => ({
        id: stage.id, title: stage.name,
        taskIds: tasks.filter((task) => task.stageId === stage.id).map((task) => task.id)
      }));
      const snapshot = buildDashboardSnapshot({
        projectId: project.id,
        capturedAt: new Date().toISOString(),
        functions,
        tasks: tasks.map((task) => ({ id: task.id, status: task.status })),
        agents: agentRows.map((agent) => ({ id: agent.id, status: agent.status, taskId: agent.taskId }))
      });
      return {
        project: { id: project.id, name: project.name, slug: project.slug, status: project.status },
        snapshot,
        workflows: runs,
        agents: agentRows.map((agent) => ({
          id: agent.id, name: agent.profileName, status: agent.status,
          taskId: agent.taskId, workerId: agent.workerId, heartbeatAt: agent.heartbeatAt
        }))
      };
    });
    if (!result) return reply.code(404).send({ error: "project_not_found" });
    return result;
  });
};
