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

  /**
   * Converts expired running attempts into a failed historical run and creates
   * the next attempt in the same transaction. The old fencing token is cleared
   * before any new worker can claim the replacement attempt.
   */
  private async recoverExpiredLeases(client: PgClientLike): Promise<void> {
    await client.query(
      `WITH expired AS (
        UPDATE agent_runs ar
        SET status = 'failed',
            error_code = 'AGENT_LEASE_EXPIRED',
            retryable = true,
            worker_id = NULL,
            lease_token = NULL,
            lease_expires_at = NULL,
            heartbeat_at = NULL,
            finished_at = clock_timestamp()
        FROM workflow_tasks wt
        WHERE ar.task_id = wt.id
          AND ar.tenant_id = $1
          AND wt.tenant_id = $1
          AND ar.status = 'running'
          AND ar.lease_expires_at <= clock_timestamp()
        RETURNING
          ar.task_id, ar.project_id, ar.workflow_run_id, ar.agent_profile_id,
          ar.attempt_number, wt.max_attempts
      ),
      task_recovery AS (
        UPDATE workflow_tasks wt
        SET status = CASE
              WHEN e.attempt_number < e.max_attempts THEN 'ready'::workflow_task_status
              ELSE 'failed'::workflow_task_status
            END,
            attempt_count = CASE
              WHEN e.attempt_number < e.max_attempts THEN attempt_count + 1
              ELSE attempt_count
            END,
            available_at = CASE
              WHEN e.attempt_number < e.max_attempts
                THEN clock_timestamp() + interval '5 seconds'
              ELSE available_at
            END,
            finished_at = CASE
              WHEN e.attempt_number < e.max_attempts THEN NULL
              ELSE clock_timestamp()
            END,
            updated_at = clock_timestamp()
        FROM expired e
        WHERE wt.id = e.task_id
          AND wt.tenant_id = $1
          AND wt.status = 'running'
        RETURNING wt.id
      )
      INSERT INTO agent_runs (
        tenant_id, project_id, workflow_run_id, task_id, agent_profile_id,
        attempt_number, status
      )
      SELECT $1, e.project_id, e.workflow_run_id, e.task_id, e.agent_profile_id,
             e.attempt_number + 1, 'queued'
      FROM expired e
      JOIN task_recovery tr ON tr.id = e.task_id
      WHERE e.attempt_number < e.max_attempts`,
      [this.tenantId]
    );
  }

  async claimNext(workerId: string, leaseMs: number): Promise<AgentJobLease | null> {
    if (!workerId.trim() || workerId.length > 160) throw new Error("INVALID_AGENT_WORKER_ID");
    if (!Number.isSafeInteger(leaseMs) || leaseMs < 3_000 || leaseMs > 300_000) {
      throw new Error("INVALID_AGENT_LEASE_DURATION");
    }

    return this.inTenant(async (client) => {
      await this.recoverExpiredLeases(client);
      const result = await client.query<ClaimedAgentRun>(
        `WITH candidate AS (
          SELECT
            ar.id, ar.tenant_id, ar.project_id, ar.workflow_run_id, ar.task_id,
            ar.agent_profile_id, ar.attempt_number, wt.max_attempts,
            wt.input, wt.budget, wt.title, wt.description,
            ap.allowed_tools, ap.permission_scopes, ap.allowed_providers,
            ap.context_budget_tokens, ap.output_tokens, ap.max_estimated_cost_micros,
            ap.require_structured_output, ap.allow_side_effects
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
            AND wt.status IN ('ready', 'pending')
            AND wt.available_at <= clock_timestamp()
          ORDER BY ar.created_at ASC, ar.id ASC
          FOR UPDATE OF ar, wt SKIP LOCKED
          LIMIT 1
        ),
        claimed AS (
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
            c.max_attempts, c.input, c.budget, c.title, c.description,
            c.allowed_tools, c.permission_scopes, c.allowed_providers,
            c.context_budget_tokens, c.output_tokens, c.max_estimated_cost_micros,
            c.require_structured_output, c.allow_side_effects
        ),
        task_claimed AS (
          UPDATE workflow_tasks wt
          SET status = 'running',
              started_at = COALESCE(wt.started_at, clock_timestamp()),
              updated_at = clock_timestamp()
          FROM claimed c
          WHERE wt.id = c.task_id
            AND wt.tenant_id = c.tenant_id
            AND wt.status IN ('ready', 'pending')
          RETURNING wt.id
        )
        SELECT
          c.id, c.tenant_id, c.project_id, c.workflow_run_id, c.task_id,
          c.agent_profile_id, c.attempt_number, c.lease_token, c.max_attempts,
          jsonb_build_object(
            'task', jsonb_build_object('title', c.title, 'description', c.description, 'input', c.input, 'budget', c.budget),
            'agentProfile', jsonb_build_object(
              'allowedTools', c.allowed_tools,
              'permissionScopes', c.permission_scopes,
              'allowedProviders', c.allowed_providers,
              'contextBudgetTokens', c.context_budget_tokens,
              'outputTokens', c.output_tokens,
              'maxEstimatedCostMicros', c.max_estimated_cost_micros,
              'requireStructuredOutput', c.require_structured_output,
              'allowSideEffects', c.allow_side_effects
            )
          ) AS payload
        FROM claimed c
        JOIN task_claimed tc ON tc.id = c.task_id`,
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
    const taskResult = JSON.stringify({ summary: safeSummary });
    const metadata = typeof resultValue === "object" && resultValue !== null
      ? resultValue as Record<string, unknown>
      : {};
    const providerId = typeof metadata.providerId === "string" ? metadata.providerId.slice(0, 100) : null;
    const modelId = typeof metadata.modelId === "string" ? metadata.modelId.slice(0, 160) : null;
    const contextHash = typeof metadata.contextHash === "string" && /^[a-f0-9]{64}$/.test(metadata.contextHash)
      ? metadata.contextHash
      : null;
    const inputTokens = Number.isSafeInteger(metadata.inputTokens) && Number(metadata.inputTokens) >= 0
      ? Number(metadata.inputTokens)
      : 0;
    const outputTokens = Number.isSafeInteger(metadata.outputTokens) && Number(metadata.outputTokens) >= 0
      ? Number(metadata.outputTokens)
      : 0;
    const estimatedCostMicros = Number.isSafeInteger(metadata.estimatedCostMicros) && Number(metadata.estimatedCostMicros) >= 0
      ? Number(metadata.estimatedCostMicros)
      : 0;
    await this.inTenant(async (client) => {
      const completed = await client.query<{ task_id: string }>(
        `UPDATE agent_runs
         SET status = 'completed',
             output_summary = $5,
             provider_id = $6,
             model_id = $7,
             context_hash = $8,
             input_tokens = $9,
             output_tokens = $10,
             estimated_cost_micros = $11,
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
           AND lease_expires_at > clock_timestamp()
         RETURNING task_id`,
        [
          lease.jobId, this.tenantId, lease.workerId, lease.leaseToken, safeSummary,
          providerId, modelId, contextHash, inputTokens, outputTokens, estimatedCostMicros
        ]
      );
      const taskId = completed.rows[0]?.task_id;
      if (!taskId) throw new Error("AGENT_LEASE_LOST");

      const task = await client.query(
        `UPDATE workflow_tasks
         SET status = 'completed',
             result = $3::jsonb,
             finished_at = clock_timestamp(),
             updated_at = clock_timestamp()
         WHERE id = $1
           AND tenant_id = $2
           AND status = 'running'`,
        [taskId, this.tenantId, taskResult]
      );
      if (task.rowCount !== 1) throw new Error("AGENT_TASK_STATE_CONFLICT");
    });
  }

  async fail(lease: AgentJobLease, failure: AgentJobFailure): Promise<void> {
    const code = /^[A-Z0-9_]{2,80}$/.test(failure.code)
      ? failure.code
      : "AGENT_JOB_EXECUTION_FAILED";
    await this.inTenant(async (client) => {
      const failed = await client.query<{
        task_id: string;
        project_id: string;
        workflow_run_id: string;
        agent_profile_id: string;
        attempt_number: number;
      }>(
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
           AND lease_expires_at > clock_timestamp()
         RETURNING task_id, project_id, workflow_run_id, agent_profile_id, attempt_number`,
        [lease.jobId, this.tenantId, lease.workerId, lease.leaseToken, code, failure.retryable]
      );
      const failedRun = failed.rows[0];
      if (!failedRun) throw new Error("AGENT_LEASE_LOST");

      const canRetry = failure.retryable && failedRun.attempt_number < lease.maxAttempts;
      const task = await client.query(
        `UPDATE workflow_tasks
         SET status = $3::workflow_task_status,
             attempt_count = CASE WHEN $3 = 'ready' THEN attempt_count + 1 ELSE attempt_count END,
             available_at = CASE WHEN $3 = 'ready' THEN clock_timestamp() + interval '5 seconds' ELSE available_at END,
             finished_at = CASE WHEN $3 = 'failed' THEN clock_timestamp() ELSE NULL END,
             updated_at = clock_timestamp()
         WHERE id = $1
           AND tenant_id = $2
           AND status = 'running'`,
        [failedRun.task_id, this.tenantId, canRetry ? "ready" : "failed"]
      );
      if (task.rowCount !== 1) throw new Error("AGENT_TASK_STATE_CONFLICT");

      if (canRetry) {
        await client.query(
          `INSERT INTO agent_runs (
             tenant_id, project_id, workflow_run_id, task_id, agent_profile_id,
             attempt_number, status
           ) VALUES ($1, $2, $3, $4, $5, $6, 'queued')`,
          [
            this.tenantId,
            failedRun.project_id,
            failedRun.workflow_run_id,
            failedRun.task_id,
            failedRun.agent_profile_id,
            failedRun.attempt_number + 1
          ]
        );
      }
    });
  }
}
