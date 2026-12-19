import Fastify from "fastify";

/**
 * Builds the HTTP API without starting a network listener.
 *
 * Keeping construction side-effect-free lets unit and integration tests use
 * Fastify's in-memory inject API. Production startup belongs to index.ts.
 * Register new route modules here; cross-cutting authentication, tenant
 * resolution and request tracing must be installed before protected routes.
 */
export function createServer() {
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

  return server;
}
