import Fastify from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import type { DatabaseRuntime } from "@karmester/database";
import type { GitHubRestRepositoryProvider } from "@karmester/repository";
import { authRoutes } from "./auth/routes.js";
import { projectRoutes } from "./projects/routes.js";
import { workflowRoutes } from "./workflows/routes.js";
import { repositoryRoutes } from "./repositories/routes.js";

export interface CreateServerOptions {
  /** Database is injected so route tests can run without startup side effects. */
  database?: DatabaseRuntime;
  secureCookies?: boolean;
  /** Optional adapter; credentials are resolved by the external broker. */
  repositoryProvider?: GitHubRestRepositoryProvider;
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
      provider: options.repositoryProvider
    });
  }

  return server;
}
