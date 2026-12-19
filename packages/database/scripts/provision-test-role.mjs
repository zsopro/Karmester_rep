import { Pool } from "pg";

/**
 * Creates a non-superuser runtime identity for CI integration tests. PostgreSQL
 * superusers bypass RLS even when FORCE ROW LEVEL SECURITY is enabled, so
 * tenant isolation tests must never run with the migration/admin connection.
 * This credential exists only inside the ephemeral CI database.
 */
const connectionString = process.env.MIGRATION_DATABASE_URL;
if (!connectionString) {
  throw new Error("MIGRATION_DATABASE_URL is required to provision the CI role.");
}

const pool = new Pool({ connectionString, max: 1 });

try {
  await pool.query(`
    DO $$
    BEGIN
      CREATE ROLE karmester_app LOGIN PASSWORD 'ci-test-only'
        NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END $$;
  `);
  await pool.query("ALTER ROLE karmester_app PASSWORD 'ci-test-only' NOSUPERUSER NOBYPASSRLS");
  await pool.query("GRANT CONNECT ON DATABASE karmester TO karmester_app");
  await pool.query("GRANT USAGE ON SCHEMA public TO karmester_app");
  await pool.query("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO karmester_app");
  await pool.query("GRANT USAGE ON TYPE membership_role TO karmester_app");
  await pool.query(
    "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO karmester_app"
  );
} finally {
  await pool.end();
}
