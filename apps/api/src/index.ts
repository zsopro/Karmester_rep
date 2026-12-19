import { createDatabase } from "@karmester/database";
import { createServer } from "./server.js";

/**
 * Production entry point. The database is a required runtime dependency for
 * authenticated API operation; tests construct createServer() directly.
 */
async function startServer(): Promise<void> {
  const port = Number(process.env.PORT ?? 3001);
  const host = process.env.HOST ?? "127.0.0.1";
  const connectionString = process.env.DATABASE_URL;

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to start the Karmester API.");
  }

  const database = createDatabase(connectionString);
  const server = createServer({
    database,
    secureCookies: process.env.NODE_ENV === "production"
  });

  server.addHook("onClose", async () => database.close());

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
