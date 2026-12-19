import type { FastifyPluginAsync } from "fastify";
import {
  createCredentialRequestSchema,
  rotateCredentialRequestSchema
} from "@karmester/contracts";
import type { DatabaseRuntime } from "@karmester/database";
import { CredentialBroker } from "../security/credential-broker.js";
import { createAuthenticate, hasValidCsrf } from "../auth/guards.js";
import { requirePermission } from "../auth/policy.js";
import "../auth/context.js";

interface CredentialPluginOptions {
  database: DatabaseRuntime;
  secureCookies: boolean;
  broker?: CredentialBroker;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i.test(value);
}

function csrfFailure(reply: import("fastify").FastifyReply) {
  return reply.code(403).send({ error: "csrf_validation_failed" });
}

export const credentialRoutes: FastifyPluginAsync<CredentialPluginOptions> = async (app, options) => {
  app.decorateRequest("auth", null);
  const authenticate = createAuthenticate(options.database, options.secureCookies);

  app.get("/", {
    preHandler: [authenticate, requirePermission("credentials:manage")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!options.broker) return reply.code(503).send({ error: "credential_broker_not_configured" });
    return options.broker.list(auth.tenantId);
  });

  app.post("/", {
    preHandler: [authenticate, requirePermission("credentials:manage")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);
    if (!options.broker) return reply.code(503).send({ error: "credential_broker_not_configured" });

    const parsed = createCredentialRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_credential_request" });

    const created = await options.broker.store({
      tenantId: auth.tenantId,
      provider: parsed.data.provider,
      displayName: parsed.data.displayName,
      secret: parsed.data.secret,
      createdBy: auth.userId,
      expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : undefined
    });
    return reply.code(201).send(created);
  });

  app.post<{ Params: { credentialId: string } }>("/:credentialId/rotate", {
    preHandler: [authenticate, requirePermission("credentials:manage")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.credentialId)) return reply.code(400).send({ error: "invalid_credential_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);
    if (!options.broker) return reply.code(503).send({ error: "credential_broker_not_configured" });

    const parsed = rotateCredentialRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_credential_rotation" });

    try {
      await options.broker.rotate(auth.tenantId, request.params.credentialId, parsed.data.secret, auth.userId);
      return reply.code(204).send();
    } catch (error) {
      if (error instanceof Error && error.message === "CREDENTIAL_NOT_AVAILABLE") {
        return reply.code(404).send({ error: "credential_not_found" });
      }
      throw error;
    }
  });

  app.delete<{ Params: { credentialId: string } }>("/:credentialId", {
    preHandler: [authenticate, requirePermission("credentials:manage")]
  }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) return reply.code(401).send({ error: "unauthorized" });
    if (!isUuid(request.params.credentialId)) return reply.code(400).send({ error: "invalid_credential_id" });
    if (!hasValidCsrf(request, auth)) return csrfFailure(reply);
    if (!options.broker) return reply.code(503).send({ error: "credential_broker_not_configured" });

    const revoked = await options.broker.revoke(auth.tenantId, request.params.credentialId, auth.userId);
    if (!revoked) return reply.code(404).send({ error: "credential_not_found" });
    return reply.code(204).send();
  });
};
