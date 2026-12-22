import {
  AgentLeaseWorker,
  PostgresAgentJobStore,
  type AgentJobHandler,
  type PgPoolLike
} from "@karmester/agent-runtime";

export interface AgentWorkerHostOptions {
  pool: PgPoolLike;
  tenantId: string;
  workerId: string;
  handler: AgentJobHandler;
  leaseMs?: number;
  heartbeatMs?: number;
  idlePollMs?: number;
}

export interface AgentWorkerHost {
  /** Resolves after stop() has ended the polling loop and active job. */
  done: Promise<void>;
  stop(): void;
}

/**
 * Composes the durable PostgreSQL queue with the fenced worker lifecycle.
 * Provider/runtime dependencies are injected by the deployment composition
 * root; this host never creates credentials or executes tools implicitly.
 */
export function startAgentWorkerHost(options: AgentWorkerHostOptions): AgentWorkerHost {
  const leaseMs = options.leaseMs ?? 30_000;
  const heartbeatMs = options.heartbeatMs ?? 8_000;
  const idlePollMs = options.idlePollMs ?? 1_000;
  const store = new PostgresAgentJobStore(options.pool, options.tenantId);
  const worker = new AgentLeaseWorker(store, options.handler, {
    workerId: options.workerId,
    leaseMs,
    heartbeatMs
  });

  const done = worker.runLoop(idlePollMs);
  return {
    done,
    stop: () => worker.stop()
  };
}
