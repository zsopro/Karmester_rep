import { readFile } from "node:fs/promises";
import { Pool } from "pg";

const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to run database migrations.");
}

const pool = new Pool({ connectionString, max: 1 });
const client = await pool.connect();

try {
  await client.query("BEGIN");
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id varchar(120) PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const migrationId = "0001_identity";
  const applied = await client.query(
    "SELECT 1 FROM schema_migrations WHERE id = $1",
    [migrationId]
  );

  if (applied.rowCount === 0) {
    const migration = await readFile(
      new URL("../migrations/0001_identity.sql", import.meta.url),
      "utf8"
    );
    await client.query(migration);
    await client.query(
      "INSERT INTO schema_migrations (id) VALUES ($1)",
      [migrationId]
    );
  }

  await client.query("COMMIT");
  process.stdout.write(`Database migrations are up to date (applied: ${applied.rowCount === 0 ? 1 : 0}).\n`);
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
