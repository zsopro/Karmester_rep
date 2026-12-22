import { redactSecrets } from "@karmester/ai";
import type {
  AgentJobFailure,
  AgentJobLease,
  AgentJobStore
} from "./lease-worker.js";

/** Minimal pg Pool/PoolClient surface, allowing tests to use a deterministic fake. */
export interface PgQueryResult<Row> {
  rows: Row[];
  rowCount: number | null;
}

export interface PgClientLike {
  query<Row = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[]
  ): Promise<PgQueryResult<Row>>;
  release(): void;
}

export interface PgPoolLike {
  connect(): Promise<PgClientLike>;
}

interface ClaimedAgentRun {
  id: string;
  tenant_id: string;
  project_id: string;
  workflow_run_id: string;
  task_id: string;
  agent_profile_id: string;
  attempt_number: number;
  max_attempts: number;
  lease_token: string;
  payload: unknown;
}

/**
 * PostgreSQL-backed lease store. Each worker instance is bound to one tenant;
 * every operation sets transaction-local RLS context before touching records.
 * Claim uses SKIP LOCKED, while every mutation compares worker ID + fencing token.
 */
export class PostgresAgentJobStore implements AgentJobStore {
  constructor(
    private readonly pool: PgPoolLike,
    private readonly tenantId: string
  ) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId)) {
      throw new Error("INVALID_AGENT_WORKER_TENANT");
    }
  }

  private async inTenant<T>(operation: (client: PgClientLike) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [this.tenantId]);
      const result = await operation(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async claimNext(workerId: string, leaseMs: number): Promise<AgentJobLease | null> {
    if (!workerId.trim() || workerId.length > 160) throw new Error("INVALID_AGENT_WORKER_ID");
    if (!Number.isSafeInteger(leaseMs) || leaseMs < 3_000 || leaseMs > 300_000) {
      throw new Error("INVALID_AGENT_LEASE_DURATION");
    }

    return this.inTenant(async (client) => {
      const result = await client.query<ClaimedAgentRun>(
        `WITH candidate AS (
          SELECT
            ar.id, ar.tenant_id, ar.project_id, ar.workflow_run_id, ar.task_id,
            ar.agent_profile_id, ar.attempt_number, wt.max_attempts,
            wt.input, wt.budget, wt.title
          FROM agent_runs ar
          JOIN workflow_tasks wt
            ON wt.id = ar.task_id
           AND wt.tenant_id = ar.tenant_id
           AND wt.project_id = ar.project_id
           AND wt.workflow_run_id = ar.workflow_run_id
          JOIN agent_profiles ap
            ON ap.id = ar.agent_profile_id
           AND ap.tenant_id = ar.tenant_id
           AND ap.enabled = true
          WHERE ar.tenant_id = $1
            AND ar.status = 'queued'
            AND ar.attempt_number <= wt.max_attempts
          ORDER BY ar.created_at ASC, ar.id ASC
          FOR UPDATE OF ar SKIP LOCKED
          LIMIT 1
        )
        UPDATE agent_runs ar
        SET status = 'running',
            worker_id = $2,
            lease_token = gen_random_uuid(),
            lease_expires_at = clock_timestamp() + ($3::integer * interval '1 millisecond'),
            heartbeat_at = clock_timestamp(),
            started_at = COALESCE(ar.started_at, clock_timestamp())
        FROM candidate c
        WHERE ar.id = c.id
          AND ar.tenant_id = c.tenant_id
          AND ar.status = 'queued'
        RETURNING
          ar.id, ar.tenant_id, ar.project_id, ar.workflow_run_id, ar.task_id,
          ar.agent_profile_id, ar.attempt_number, ar.lease_token,
          c.max_attempts,
          jsonb_build_object('title', c.title, 'input', c.input, 'budget', c.budget) AS payload`,
        [this.tenantId, workerId, leaseMs]
      );

      const row = result.rows[0];
      if (!row) return null;
      return {
        jobId: row.id,
        workerId,
        tenantId: row.tenant_id,
        projectId: row.project_id,
        workflowRunId: row.workflow_run_id,
        taskId: row.task_id,
        agentProfileId: row.agent_profile_id,
        attemptNumber: row.attempt_number,
        maxAttempts: row.max_attempts,
        leaseToken: row.lease_token,
        payload: row.payload
      };
    });
  }

  async heartbeat(lease: AgentJobLease, leaseMs: number): Promise<boolean> {
    return this.inTenant(async (client) => {
      const result = await client.query(
        `UPDATE agent_runs
         SET heartbeat_at = clock_timestamp(),
             lease_expires_at = clock_timestamp() + ($5::integer * interval '1 millisecond')
         WHERE id = $1
           AND tenant_id = $2
           AND worker_id = $3
           AND lease_token = $4::uuid
           AND status = 'running'
           AND lease_expires_at > clock_timestamp()`,
        [lease.jobId, this.tenantId, lease.workerId, lease.leaseToken, leaseMs]
      );
      return result.rowCount === 1;
    });
  }

  async complete(lease: AgentJobLease, resultValue: unknown): Promise<void> {
    const serialized = JSON.stringify(resultValue ?? null);
    const safeSummary = redactSecrets(serialized).text.slice(0, 8_000);
    await this.inTenant(async (client) => {
      const result = await client.query(
        `UPDATE agent_runs
         SET status = 'completed',
             output_summary = $5,
             worker_id = NULL,
             lease_token = NULL,
             lease_expires_at = NULL,
             heartbeat_at = NULL,
             retryable = false,
             finished_at = clock_timestamp()
         WHERE id = $1
           AND tenant_id = $2
           AND worker_id = $3
           AND lease_token = $4::uuid
           AND status = 'running'
           AND lease_expires_at > clock_timestamp()`,
        [lease.jobId, this.tenantId, lease.workerId, lease.leaseToken, safeSummary]
      );
      if (result.rowCount !== 1) throw new Error("AGENT_LEASE_LOST");
    });
  }

  async fail(lease: AgentJobLease, failure: AgentJobFailure): Promise<void> {
    const code = /^[A-Z0-9_]{2,80}$/.test(failure.code)
      ? failure.code
      : "AGENT_JOB_EXECUTION_FAILED";
    await this.inTenant(async (client) => {
      const result = await client.query(
        `UPDATE agent_runs
         SET status = 'failed',
             error_code = $5,
             retryable = $6,
             worker_id = NULL,
             lease_token = NULL,
             lease_expires_at = NULL,
             heartbeat_at = NULL,
             finished_at = clock_timestamp()
         WHERE id = $1
           AND tenant_id = $2
           AND worker_id = $3
           AND lease_token = $4::uuid
           AND status = 'running'
           AND lease_expires_at > clock_timestamp()`,
        [lease.jobId, this.tenantId, lease.workerId, lease.leaseToken, code, failure.retryable]
      );
      if (result.rowCount !== 1) throw new Error("AGENT_LEASE_LOST");
    });
  }
}
