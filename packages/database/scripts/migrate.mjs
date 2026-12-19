import { readFile, readdir } from "node:fs/promises";
import { Pool } from "pg";

const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("MIGRATION_DATABASE_URL or DATABASE_URL is required to run migrations.");
}

const pool = new Pool({ connectionString, max: 1 });
const client = await pool.connect();

try {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id varchar(120) PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const migrationDirectory = new URL("../migrations/", import.meta.url);
  const migrationFiles = (await readdir(migrationDirectory))
    .filter((name) => name.endsWith(".sql"))
    .sort();

  for (const fileName of migrationFiles) {
    const migrationId = fileName.replace(/\.sql$/, "");
    const applied = await client.query(
      "SELECT 1 FROM schema_migrations WHERE id = $1",
      [migrationId]
    );
    if (applied.rowCount > 0) continue;

    const migrationSql = await readFile(new URL(fileName, migrationDirectory), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(migrationSql);
      await client.query("INSERT INTO schema_migrations (id) VALUES ($1)", [migrationId]);
      await client.query("COMMIT");
      process.stdout.write(`Applied database migration ${migrationId}.\n`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }

  process.stdout.write("Database migrations are up to date.\n");
} finally {
  client.release();
  await pool.end();
}
