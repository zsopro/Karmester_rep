import { Pool, type PoolClient } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import * as schema from "./schema.js";

export type Database = NodePgDatabase<typeof schema>;

export interface DatabaseRuntime {
  /** Unscoped connection for authentication/bootstrap-only operations. */
  db: Database;
  /**
   * Runs all work in one transaction after setting a transaction-local tenant
   * context. PostgreSQL RLS reads this value; it is automatically cleared on
   * commit/rollback and cannot leak through a pooled connection.
   */
  withTenantScope<T>(
    tenantId: string,
    operation: (scopedDb: Database) => Promise<T>
  ): Promise<T>;
  close(): Promise<void>;
}

/**
 * Creates the PostgreSQL runtime. The caller owns lifecycle and must call
 * close() during graceful shutdown. Runtime credentials must have only the
 * permissions required by the application; migration credentials are separate.
 */
export function createDatabase(connectionString: string): DatabaseRuntime {
  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000
  });

  const db = drizzle(pool, { schema });

  async function withTenantScope<T>(
    tenantId: string,
    operation: (scopedDb: Database) => Promise<T>
  ): Promise<T> {
    const client: PoolClient = await pool.connect();

    try {
      await client.query("BEGIN");
      // set_config(..., true) is transaction-local. Session-level SET would
      // risk leaking a tenant context when a pooled connection is reused.
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);

      const scopedDb = drizzle(client, { schema });
      const result = await operation(scopedDb);

      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    db,
    withTenantScope,
    async close() {
      await pool.end();
    }
  };
}
