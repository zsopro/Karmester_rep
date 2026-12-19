import { and, eq } from "drizzle-orm";
import type { FastifyPluginAsync } from "fastify";
import {
  auditEvents,
  projects,
  repositoryBindings,
  type DatabaseRuntime
} from "@karmester/database";
import {
  createRepositoryBindingRequestSchema,
  createRepositoryBranchRequestSchema,
  repositoryCommitRequestSchema
} from "@karmester/contracts";
import {
  assertWritableBranch,
  BranchPolicyError,
  RepositoryProviderError,
  type BranchPolicy,
  type GitHubRestRepositoryProvider
} from "@karmester/repository";
import { createAuthenticate, hasValidCsrf } from "../auth/guards.js";
import { requirePermission } from "../auth/policy.js";
import "../auth/context.js";

interface RepositoryPluginOptions {
  database: DatabaseRuntime;
  secureCookies: boolean;
  provider?: GitHubRestRepositoryProvider;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function csrfFailure(reply: import("fastify").FastifyReply) {
  return reply.code(403).send({ error: "csrf_validation_failed" });
}

function toBranchPolicy(binding: typeof repositoryBindings.$inferSelect): BranchPolicy {
  return {
    activeBranch: binding.activeBranch,
    protectedBranches: binding.protectedBranches,
    allowedBranchPrefixes: binding.allowedBranchPrefixes
  };
}

function handleRepositoryError(reply: import("fastify").FastifyReply, error: unknown) {
  if (error instanceof BranchPolicyError) {
    return reply.code(error.code === "INVALID_BRANCH" ? 400 : 403).send({ error: error.code });
  }
  if (error instanceof RepositoryProviderError) {
    const status = error.statusCode === 404 ? 404 :
      error.statusCode === 409 || error.statusCode === 422 ? 409 :
      error.statusCode === 403 ? 502 :
      error.statusCode === 429 ? 503 : 502;
    return reply.code(status).send({ error: error.code });
  }
  throw error;
}

export const repositoryRoutes: FastifyPluginAsync<RepositoryPluginOptions> = async (app, options) => {
  app.decorateRequest("auth", null);
  const authenticate = createAuthenticate(options.database, options.secureCookies);

  app.get<{ Params: { projectId: string } }>("/:projectId/repositories", {
    preHandler: [authenticate, requirePermission("repository:read")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });

    return options.database.withTenantScope(auth.tenantId, (db) =>
      db.select().from(repositoryBindings).where(and(
        eq(repositoryBindings.tenantId, auth.tenantId),
        eq(repositoryBindings.projectId, request.params.projectId)
      ))
    );
  });

  app.post<{ Params: { projectId: string } }>("/:projectId/repositories", {
    preHandler: [authenticate, requirePermission("repository:write")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.projectId)) return reply.code(400).send({ error: "invalid_project_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);

    const parsed = createRepositoryBindingRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_repository_binding" });

    const input = parsed.data;
    const branchPolicy: BranchPolicy = {
      activeBranch: input.activeBranch,
      protectedBranches: input.protectedBranches,
      allowedBranchPrefixes: input.allowedBranchPrefixes
    };
    try {
      // Validate the active branch at configuration time. A protected branch
      // cannot be selected as the autonomous write target.
      assertWritableBranch(input.activeBranch, branchPolicy);
    } catch (error) {
      return handleRepositoryError(reply, error);
    }

    const result = await options.database.withTenantScope(auth.tenantId, async (db) => {
      const [project] = await db.select({ id: projects.id }).from(projects).where(
        eq(projects.id, request.params.projectId)
      ).limit(1);
      if (!project) return null;

      const [binding] = await db.insert(repositoryBindings).values({
        tenantId: auth.tenantId,
        projectId: project.id,
        provider: input.provider,
        repositoryOwner: input.repositoryOwner,
        repositoryName: input.repositoryName,
        defaultBranch: input.defaultBranch,
        activeBranch: input.activeBranch,
        protectedBranches: input.protectedBranches,
        allowedBranchPrefixes: input.allowedBranchPrefixes,
        accessMode: input.accessMode,
        credentialRef: input.credentialRef
      }).returning();
      if (!binding) return null;

      await db.insert(auditEvents).values({
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        action: "repository.binding.created",
        targetType: "repository_binding",
        targetId: binding.id,
        metadata: {
          provider: binding.provider,
          repositoryOwner: binding.repositoryOwner,
          repositoryName: binding.repositoryName,
          activeBranch: binding.activeBranch,
          accessMode: binding.accessMode
        }
      });
      return binding;
    });

    if (!result) return reply.code(404).send({ error: "project_not_found_or_binding_failed" });
    return reply.code(201).send(result);
  });

  app.get<{ Params: { projectId: string; bindingId: string } }>(
    "/:projectId/repositories/:bindingId/branches",
    { preHandler: [authenticate, requirePermission("repository:read")] },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.code(401).send({ error: "unauthorized" });
      if (!isUuid(request.params.projectId) || !isUuid(request.params.bindingId)) {
        return reply.code(400).send({ error: "invalid_identifier" });
      }
      if (!options.provider) return reply.code(503).send({ error: "repository_provider_not_configured" });

      const [binding] = await options.database.withTenantScope(auth.tenantId, (db) =>
        db.select().from(repositoryBindings).where(and(
          eq(repositoryBindings.id, request.params.bindingId),
          eq(repositoryBindings.projectId, request.params.projectId)
        )).limit(1)
      );
      if (!binding) return reply.code(404).send({ error: "repository_binding_not_found" });

      try {
        return await options.provider.listBranches({
          owner: binding.repositoryOwner,
          repository: binding.repositoryName,
          tenantId: auth.tenantId,
          credentialRef: binding.credentialRef ?? undefined
        });
      } catch (error) {
        return handleRepositoryError(reply, error);
      }
    }
  );

  app.get<{ Params: { projectId: string; bindingId: string }; Querystring: { path?: string; ref?: string } }>(
    "/:projectId/repositories/:bindingId/file",
    { preHandler: [authenticate, requirePermission("repository:read")] },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.code(401).send({ error: "unauthorized" });
      if (!isUuid(request.params.projectId) || !isUuid(request.params.bindingId)) {
        return reply.code(400).send({ error: "invalid_identifier" });
      }
      if (!request.query.path || !request.query.ref) {
        return reply.code(400).send({ error: "explicit_file_path_and_ref_required" });
      }
      if (!options.provider) return reply.code(503).send({ error: "repository_provider_not_configured" });

      const [binding] = await options.database.withTenantScope(auth.tenantId, (db) =>
        db.select().from(repositoryBindings).where(and(
          eq(repositoryBindings.id, request.params.bindingId),
          eq(repositoryBindings.projectId, request.params.projectId)
        )).limit(1)
      );
      if (!binding) return reply.code(404).send({ error: "repository_binding_not_found" });

      try {
        return await options.provider.readFile({
          owner: binding.repositoryOwner,
          repository: binding.repositoryName,
          tenantId: auth.tenantId,
          credentialRef: binding.credentialRef ?? undefined
        }, request.query.path, request.query.ref);
      } catch (error) {
        return handleRepositoryError(reply, error);
      }
    }
  );

  app.post<{ Params: { projectId: string; bindingId: string } }>(
    "/:projectId/repositories/:bindingId/branches",
    { preHandler: [authenticate, requirePermission("repository:write")] },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.code(401).send({ error: "unauthorized" });
      if (!isUuid(request.params.projectId) || !isUuid(request.params.bindingId)) {
        return reply.code(400).send({ error: "invalid_identifier" });
      }
      if (!hasValidCsrf(request, auth)) return csrfFailure(reply);
      if (!options.provider) return reply.code(503).send({ error: "repository_provider_not_configured" });

      const parsed = createRepositoryBranchRequestSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_branch_request" });

      const [binding] = await options.database.withTenantScope(auth.tenantId, (db) =>
        db.select().from(repositoryBindings).where(and(
          eq(repositoryBindings.id, request.params.bindingId),
          eq(repositoryBindings.projectId, request.params.projectId)
        )).limit(1)
      );
      if (!binding) return reply.code(404).send({ error: "repository_binding_not_found" });
      if (binding.accessMode !== "write") return reply.code(403).send({ error: "repository_is_read_only" });

      try {
        const created = await options.provider.createBranch({
          owner: binding.repositoryOwner,
          repository: binding.repositoryName,
          tenantId: auth.tenantId,
          credentialRef: binding.credentialRef ?? undefined
        }, parsed.data.branch, parsed.data.fromBranch, toBranchPolicy(binding));

        await options.database.withTenantScope(auth.tenantId, (db) => db.insert(auditEvents).values({
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          action: "repository.branch.created",
          targetType: "repository_binding",
          targetId: binding.id,
          metadata: { branch: created.branch, sourceBranch: parsed.data.fromBranch }
        }));
        return reply.code(201).send(created);
      } catch (error) {
        return handleRepositoryError(reply, error);
      }
    }
  );

  app.post<{ Params: { projectId: string; bindingId: string } }>(
    "/:projectId/repositories/:bindingId/commits",
    { preHandler: [authenticate, requirePermission("repository:write")] },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.code(401).send({ error: "unauthorized" });
      if (!isUuid(request.params.projectId) || !isUuid(request.params.bindingId)) {
        return reply.code(400).send({ error: "invalid_identifier" });
      }
      if (!hasValidCsrf(request, auth)) return csrfFailure(reply);
      if (!options.provider) return reply.code(503).send({ error: "repository_provider_not_configured" });

      const parsed = repositoryCommitRequestSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: "invalid_repository_commit" });

      const [binding] = await options.database.withTenantScope(auth.tenantId, (db) =>
        db.select().from(repositoryBindings).where(and(
          eq(repositoryBindings.id, request.params.bindingId),
          eq(repositoryBindings.projectId, request.params.projectId)
        )).limit(1)
      );
      if (!binding) return reply.code(404).send({ error: "repository_binding_not_found" });
      if (binding.accessMode !== "write") return reply.code(403).send({ error: "repository_is_read_only" });

      try {
        const committed = await options.provider.commitFiles({
          owner: binding.repositoryOwner,
          repository: binding.repositoryName
        }, parsed.data.branch, parsed.data.files, parsed.data.message, toBranchPolicy(binding));

        await options.database.withTenantScope(auth.tenantId, (db) => db.insert(auditEvents).values({
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          action: "repository.commit.created",
          targetType: "repository_binding",
          targetId: binding.id,
          metadata: { branch: committed.branch, commitSha: committed.commitSha, fileCount: parsed.data.files.length }
        }));
        return reply.code(201).send(committed);
      } catch (error) {
        return handleRepositoryError(reply, error);
      }
    }
  );
};
