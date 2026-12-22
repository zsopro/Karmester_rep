import { describe, expect, it, vi } from "vitest";
import {
  PostgresAgentJobStore,
  type PgClientLike,
  type PgPoolLike,
  type PgQueryResult
} from "../src/postgres-job-store.js";

const tenantId = "11111111-1111-4111-8111-111111111111";
const claimedRow = {
  id: "22222222-2222-4222-8222-222222222222",
  tenant_id: tenantId,
  project_id: "33333333-3333-4333-8333-333333333333",
  workflow_run_id: "44444444-4444-4444-8444-444444444444",
  task_id: "55555555-5555-4555-8555-555555555555",
  agent_profile_id: "66666666-6666-4666-8666-666666666666",
  attempt_number: 1,
  max_attempts: 3,
  lease_token: "77777777-7777-4777-8777-777777777777",
  payload: { title: "Test", input: { prompt: "hello" }, budget: {} }
};

function createPool(rowCount = 1): { pool: PgPoolLike; calls: Array<{ sql: string; values?: readonly unknown[] }>; release: ReturnType<typeof vi.fn> } {
  const calls: Array<{ sql: string; values?: readonly unknown[] }> = [];
  const release = vi.fn();
  const client = {
    query: vi.fn(async <Row>(sql: string, values?: readonly unknown[]): Promise<PgQueryResult<Row>> => {
      calls.push({ sql, values });
      let rows: Row[] = [];
      if (rowCount > 0) {
        if (sql.includes("WITH candidate")) rows = [claimedRow as Row];
        else if (sql.includes("RETURNING task_id, project_id")) {
          rows = [{
            task_id: claimedRow.task_id,
            project_id: claimedRow.project_id,
            workflow_run_id: claimedRow.workflow_run_id,
            agent_profile_id: claimedRow.agent_profile_id,
            attempt_number: 1
          } as Row];
        } else if (sql.includes("RETURNING task_id")) {
          rows = [{ task_id: claimedRow.task_id } as Row];
        }
      }
      return { rows, rowCount };
    }),
    release
  } as unknown as PgClientLike;
  return {
    pool: { connect: async () => client },
    calls,
    release
  };
}

describe("PostgresAgentJobStore", () => {
  it("claims a tenant-scoped job and returns its fencing identity", async () => {
    const { pool, calls, release } = createPool();
    const store = new PostgresAgentJobStore(pool, tenantId);

    const lease = await store.claimNext("worker-a", 15_000);

    expect(lease).toMatchObject({
      jobId: claimedRow.id,
      workerId: "worker-a",
      tenantId,
      projectId: claimedRow.project_id,
      workflowRunId: claimedRow.workflow_run_id,
      taskId: claimedRow.task_id,
      agentProfileId: claimedRow.agent_profile_id,
      attemptNumber: 1,
      maxAttempts: 3,
      leaseToken: claimedRow.lease_token,
      payload: claimedRow.payload
    });
    expect(calls[0].sql).toBe("BEGIN");
    expect(calls[1].sql).toContain("set_config('app.tenant_id'");
    expect(calls[2].sql).toContain("ar.lease_expires_at <= clock_timestamp()");
    expect(calls[2].sql).toContain("INSERT INTO agent_runs");
    expect(calls[2].values).toEqual([tenantId]);
    expect(calls[3].sql).toContain("FOR UPDATE OF ar, wt SKIP LOCKED");
    expect(calls[3].sql).toContain("wt.available_at <= clock_timestamp()");
    expect(calls[3].values).toEqual([tenantId, "worker-a", 15_000]);
    expect(calls[4].sql).toBe("COMMIT");
    expect(release).toHaveBeenCalledOnce();
  });

  it("uses tenant, worker and fencing token when renewing a lease", async () => {
    const { pool, calls } = createPool(1);
    const store = new PostgresAgentJobStore(pool, tenantId);
    const lease = {
      jobId: claimedRow.id,
      workerId: "worker-a",
      tenantId,
      projectId: claimedRow.project_id,
      workflowRunId: claimedRow.workflow_run_id,
      taskId: claimedRow.task_id,
      agentProfileId: claimedRow.agent_profile_id,
      attemptNumber: 1,
      maxAttempts: 3,
      leaseToken: claimedRow.lease_token,
      payload: {}
    };

    await expect(store.heartbeat(lease, 15_000)).resolves.toBe(true);
    expect(calls[2].sql).toContain("worker_id = $3");
    expect(calls[2].sql).toContain("lease_token = $4::uuid");
    expect(calls[2].values).toEqual([lease.jobId, tenantId, "worker-a", lease.leaseToken, 15_000]);
  });

  it("rejects completion when the fencing token no longer owns the run", async () => {
    const { pool } = createPool(0);
    const store = new PostgresAgentJobStore(pool, tenantId);
    const lease = {
      jobId: claimedRow.id,
      workerId: "worker-a",
      tenantId,
      projectId: claimedRow.project_id,
      workflowRunId: claimedRow.workflow_run_id,
      taskId: claimedRow.task_id,
      agentProfileId: claimedRow.agent_profile_id,
      attemptNumber: 1,
      maxAttempts: 3,
      leaseToken: claimedRow.lease_token,
      payload: {}
    };

    await expect(store.complete(lease, { output: "done" })).rejects.toThrow("AGENT_LEASE_LOST");
  });

  it("completes the run and its workflow task in the same tenant transaction", async () => {
    const { pool, calls } = createPool(1);
    const store = new PostgresAgentJobStore(pool, tenantId);
    const lease = {
      jobId: claimedRow.id,
      workerId: "worker-a",
      tenantId,
      projectId: claimedRow.project_id,
      workflowRunId: claimedRow.workflow_run_id,
      taskId: claimedRow.task_id,
      agentProfileId: claimedRow.agent_profile_id,
      attemptNumber: 1,
      maxAttempts: 3,
      leaseToken: claimedRow.lease_token,
      payload: {}
    };

    await expect(store.complete(lease, {
      output: "done",
      providerId: "openai",
      modelId: "test-model",
      contextHash: "a".repeat(64),
      inputTokens: 123,
      outputTokens: 45,
      estimatedCostMicros: 67
    })).resolves.toBeUndefined();
    expect(calls[2].sql).toContain("lease_token = $4::uuid");
    expect(calls[2].sql).toContain("estimated_cost_micros = $11");
    expect(calls[2].values?.slice(5)).toEqual([
      "openai", "test-model", "a".repeat(64), 123, 45, 67
    ]);
    expect(calls[3].sql).toContain("UPDATE workflow_tasks");
    expect(calls[3].sql).toContain("status = 'completed'");
    expect(calls[4].sql).toBe("COMMIT");
  });

  it("creates the next queued attempt atomically for a retryable failure", async () => {
    const { pool, calls } = createPool(1);
    const store = new PostgresAgentJobStore(pool, tenantId);
    const lease = {
      jobId: claimedRow.id,
      workerId: "worker-a",
      tenantId,
      projectId: claimedRow.project_id,
      workflowRunId: claimedRow.workflow_run_id,
      taskId: claimedRow.task_id,
      agentProfileId: claimedRow.agent_profile_id,
      attemptNumber: 1,
      maxAttempts: 3,
      leaseToken: claimedRow.lease_token,
      payload: {}
    };

    await expect(store.fail(lease, { code: "TEMPORARY_FAILURE", retryable: true })).resolves.toBeUndefined();
    expect(calls[2].sql).toContain("UPDATE agent_runs");
    expect(calls[3].sql).toContain("UPDATE workflow_tasks");
    expect(calls[3].values?.[2]).toBe("ready");
    expect(calls[4].sql).toContain("INSERT INTO agent_runs");
    expect(calls[4].values?.[5]).toBe(2);
    expect(calls[5].sql).toBe("COMMIT");
  });

  it("rejects invalid tenant identifiers before opening a connection", () => {
    const pool = { connect: vi.fn() } as unknown as PgPoolLike;
    expect(() => new PostgresAgentJobStore(pool, "not-a-uuid")).toThrow("INVALID_AGENT_WORKER_TENANT");
    expect(pool.connect).not.toHaveBeenCalled();
  });
});
