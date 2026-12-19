import Fastify from "fastify";

/**
 * Creates the HTTP API instance.
 *
 * Keeping construction separate from startup makes the application testable:
 * tests can inject requests without binding a network port. Route registration
 * belongs here or in dedicated route modules; startup side effects stay below.
 */
export function createServer() {
  const server = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? "info"
    }
  });

  // Liveness endpoint: confirms only that the process can answer HTTP requests.
  // Database, queue and dependency readiness checks will be separate endpoints.
  server.get("/health/live", async () => ({
    status: "ok",
    service: "karmester-api"
  }));

  return server;
}

/**
 * Starts the API only when this module is executed as the application entry.
 * The host/port are environment-configurable; the safe local default binds
 * loopback rather than exposing the development server to the local network.
 */
const server = createServer();
const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "127.0.0.1";

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

try {
  await server.listen({ port, host });
} catch (error) {
  server.log.error(error);
  process.exitCode = 1;
}
