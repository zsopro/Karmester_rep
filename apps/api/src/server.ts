import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import type { DatabaseRuntime } from "@karmester/database";
import { GitHubRestRepositoryProvider, type GitHubRestRepositoryProvider as GitHubProviderType } from "@karmester/repository";
import type { CredentialBroker } from "./security/credential-broker.js";
import { authRoutes } from "./auth/routes.js";
import { projectRoutes } from "./projects/routes.js";
import { workflowRoutes } from "./workflows/routes.js";
import { repositoryRoutes } from "./repositories/routes.js";
import { credentialRoutes } from "./security/credential-routes.js";
import { BrokerBackedGitHubTokenResolver } from "./security/github-token-resolver.js";
import { agentRoutes } from "./agents/routes.js";
import { operationsRoutes } from "./operations/routes.js";
import { discoveryRoutes } from "./discovery/routes.js";

export interface CreateServerOptions {
  /** Database is injected so route tests can run without startup side effects. */
  database?: DatabaseRuntime;
  secureCookies?: boolean;
  /** Optional adapter; credentials are resolved by the external broker. */
  repositoryProvider?: GitHubProviderType;
  credentialBroker?: CredentialBroker;
}

/**
 * Builds the HTTP API without starting a network listener.
 *
 * Cookie parsing and route-level rate limiting are installed at the root so
 * every feature module shares the same security boundary. Production startup
 * belongs to index.ts; tests can inject requests without binding a port.
 */
export function createServer(options: CreateServerOptions = {}) {
  const server = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? "info"
    }
  });

  server.register(cookie);
  server.register(rateLimit, { global: false });

  // Liveness confirms only that the process can answer HTTP requests.
  server.get("/health/live", async () => ({
    status: "ok",
    service: "karmester-api"
  }));

  if (options.database) {
    const secureCookies = options.secureCookies ?? false;
    const repositoryProvider = options.repositoryProvider ?? (options.credentialBroker
      ? new GitHubRestRepositoryProvider(new BrokerBackedGitHubTokenResolver(options.credentialBroker))
      : undefined);
    server.register(authRoutes, {
      prefix: "/auth",
      database: options.database,
      secureCookies
    });
    server.register(projectRoutes, {
      prefix: "/projects",
      database: options.database,
      secureCookies
    });
    server.register(workflowRoutes, {
      prefix: "/projects",
      database: options.database,
      secureCookies
    });
    server.register(repositoryRoutes, {
      prefix: "/projects",
      database: options.database,
      secureCookies,
      provider: repositoryProvider
    });
    server.register(credentialRoutes, {
      prefix: "/credentials",
      database: options.database,
      secureCookies,
      broker: options.credentialBroker
    });
    server.register(agentRoutes, {
      prefix: "/agents",
      database: options.database,
      secureCookies
    });
  }

  return server;
}
