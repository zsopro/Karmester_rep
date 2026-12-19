import { createServer } from "./server.js";

/**
 * Production entry point. Importing createServer from server.ts has no
 * network side effects; only this entry point binds the configured listener.
 * Keeping the boundary explicit makes the HTTP application testable.
 */
async function startServer(): Promise<void> {
  const port = Number(process.env.PORT ?? 3001);
  const host = process.env.HOST ?? "127.0.0.1";

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  const server = createServer();

  try {
    await server.listen({ port, host });
  } catch (error) {
    server.log.error(error);
    await server.close();
    process.exitCode = 1;
  }
}

void startServer().catch((error: unknown) => {
  // Startup errors must remain visible to the process supervisor.
  process.stderr.write(
    `Karmester API startup failed: ${error instanceof Error ? error.message : "unknown error"}\n`
  );
  process.exitCode = 1;
});
