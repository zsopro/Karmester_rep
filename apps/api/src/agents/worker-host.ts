import {
  AgentFleet,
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

export interface AgentWorkerFleetHostOptions extends Omit<AgentWorkerHostOptions, "workerId"> {
  workerIdPrefix: string;
  maxWorkers: number;
  initialWorkers?: number;
}
export interface AgentWorkerFleetHost {
  ready: Promise<void>;
  done: Promise<void>;
  resize(workerCount: number): Promise<ReturnType<AgentFleet["snapshot"]>>;
  snapshot(): ReturnType<AgentFleet["snapshot"]>;
  stop(): Promise<void>;
}

/** Multi-worker deployment composition with bounded, runtime-adjustable capacity. */
export function startAgentWorkerFleetHost(options: AgentWorkerFleetHostOptions): AgentWorkerFleetHost {
  const fleet = new AgentFleet(
    (workerId) => new PostgresAgentJobStore(options.pool, options.tenantId),
    options.handler,
    {
      workerIdPrefix: options.workerIdPrefix,
      maxWorkers: options.maxWorkers,
      initialWorkers: options.initialWorkers,
      leaseMs: options.leaseMs ?? 30_000,
      heartbeatMs: options.heartbeatMs ?? 8_000,
      idlePollMs: options.idlePollMs ?? 1_000
    }
  );
  let resolveDone: (() => void) | undefined;
  const done = new Promise<void>((resolve) => { resolveDone = resolve; });
  const ready = fleet.start();
  return {
    ready,
    done,
    resize: (workerCount) => fleet.resize(workerCount),
    snapshot: () => fleet.snapshot(),
    async stop() {
      try {
        await ready;
        await fleet.stop();
      } finally {
        resolveDone?.();
      }
    }
  };
}
