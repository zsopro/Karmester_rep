import Fastify from "fastify";
import type { DatabaseRuntime } from "@karmester/database";
import { authRoutes } from "./auth/routes.js";

export interface CreateServerOptions {
  /** Database is injected so route tests can run without startup side effects. */
  database?: DatabaseRuntime;
  secureCookies?: boolean;
}

/**
 * Builds the HTTP API without starting a network listener.
 *
 * Keeping construction side-effect-free lets tests use Fastify's in-memory
 * inject API. Production startup belongs to index.ts. Authentication routes
 * are enabled only when the caller provides the database runtime.
 */
export function createServer(options: CreateServerOptions = {}) {
  const server = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? "info"
    }
  });

  // Liveness means only that this process can answer requests. Dependency
  // readiness is deliberately separate so orchestrators can distinguish
  // a live process from one that can currently serve business traffic.
  server.get("/health/live", async () => ({
    status: "ok",
    service: "karmester-api"
  }));

  if (options.database) {
    server.register(authRoutes, {
      prefix: "/auth",
      database: options.database,
      secureCookies: options.secureCookies ?? false
    });
  }

  return server;
}
