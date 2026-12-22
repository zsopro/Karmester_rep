import { createDatabase } from "@karmester/database";
import {
  CredentialBroker,
  createCredentialKeyringFromJson,
  createSingleKeyKeyring
} from "./security/credential-broker.js";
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

  const encodedKeyring = process.env.CREDENTIAL_KEYRING_JSON;
  const encodedSingleKey = process.env.CREDENTIAL_ENCRYPTION_KEY_BASE64;
  if (process.env.NODE_ENV === "production" && !encodedKeyring && !encodedSingleKey) {
    throw new Error("CREDENTIAL_KEYRING_JSON or CREDENTIAL_ENCRYPTION_KEY_BASE64 is required in production.");
  }
  const keyring = encodedKeyring
    ? createCredentialKeyringFromJson(encodedKeyring)
    : encodedSingleKey
      ? createSingleKeyKeyring(encodedSingleKey, Number(process.env.CREDENTIAL_KEY_VERSION ?? "1"))
      : undefined;

  const database = createDatabase(connectionString);
  const credentialBroker = keyring ? new CredentialBroker(database, keyring) : undefined;
  const server = createServer({
    database,
    credentialBroker,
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
