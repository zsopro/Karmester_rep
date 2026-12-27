import {
  AgentLeaseWorker,
  type AgentJobHandler,
  type AgentJobStore
} from "./lease-worker.js";

export interface AgentFleetOptions {
  workerIdPrefix: string;
  maxWorkers: number;
  initialWorkers?: number;
  leaseMs: number;
  heartbeatMs: number;
  idlePollMs?: number;
  onWorkerError?: (workerId: string, error: unknown) => void;
}
export interface AgentFleetWorkerSnapshot { workerId: string; state: "running" | "stopping"; }
export interface AgentFleetSnapshot {
  desiredWorkers: number;
  activeWorkers: number;
  workers: AgentFleetWorkerSnapshot[];
}
type WorkerEntry = {
  worker: AgentLeaseWorker;
  state: "running" | "stopping";
  done: Promise<void>;
};

/**
 * Dynamically scales independent lease workers. Every worker has its own
 * identity and fenced lease; resizing never steals or completes another
 * worker's in-flight job.
 */
export class AgentFleet {
  private readonly workers = new Map<string, WorkerEntry>();
  private nextWorkerNumber = 1;
  private desiredWorkers = 0;
  private started = false;

  constructor(
    private readonly storeFactory: (workerId: string) => AgentJobStore,
    private readonly handler: AgentJobHandler,
    private readonly options: AgentFleetOptions
  ) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}$/.test(options.workerIdPrefix) ||
      !Number.isSafeInteger(options.maxWorkers) || options.maxWorkers < 1 || options.maxWorkers > 128 ||
      !Number.isSafeInteger(options.leaseMs) || options.leaseMs < 3_000 || options.leaseMs > 300_000 ||
      !Number.isSafeInteger(options.heartbeatMs) || options.heartbeatMs < 1_000 ||
      options.heartbeatMs >= options.leaseMs / 2 ||
      (options.initialWorkers !== undefined &&
        (!Number.isSafeInteger(options.initialWorkers) || options.initialWorkers < 0 ||
          options.initialWorkers > options.maxWorkers))) {
      throw new Error("INVALID_AGENT_FLEET_OPTIONS");
    }
  }

  async start(): Promise<void> {
    if (this.started) throw new Error("AGENT_FLEET_ALREADY_STARTED");
    this.started = true;
    await this.resize(this.options.initialWorkers ?? 1);
  }

  async resize(workerCount: number): Promise<AgentFleetSnapshot> {
    if (!Number.isSafeInteger(workerCount) || workerCount < 0 || workerCount > this.options.maxWorkers) {
      throw new Error("AGENT_FLEET_SIZE_OUT_OF_RANGE");
    }
    if (!this.started && workerCount > 0) this.started = true;
    this.desiredWorkers = workerCount;

    while (this.workers.size < workerCount) this.startWorker();
    if (this.workers.size > workerCount) {
      const retiring = [...this.workers.entries()].slice(workerCount);
      for (const [workerId, entry] of retiring) {
        entry.state = "stopping";
        entry.worker.stop();
        await entry.done;
        this.workers.delete(workerId);
      }
    }
    return this.snapshot();
  }

  snapshot(): AgentFleetSnapshot {
    return {
      desiredWorkers: this.desiredWorkers,
      activeWorkers: [...this.workers.values()].filter((entry) => entry.state === "running").length,
      workers: [...this.workers.entries()].map(([workerId, entry]) => ({
        workerId, state: entry.state
      }))
    };
  }

  async stop(): Promise<void> {
    if (!this.started) return;
    await this.resize(0);
    this.started = false;
  }

  private startWorker(): void {
    const workerId = `${this.options.workerIdPrefix}-${this.nextWorkerNumber++}`;
    const worker = new AgentLeaseWorker(this.storeFactory(workerId), this.handler, {
      workerId,
      leaseMs: this.options.leaseMs,
      heartbeatMs: this.options.heartbeatMs
    });
    const entry: WorkerEntry = {
      worker,
      state: "running",
      done: Promise.resolve()
    };
    entry.done = worker.runLoop(this.options.idlePollMs ?? 1_000).catch((error: unknown) => {
      entry.state = "stopping";
      this.workers.delete(workerId);
      this.options.onWorkerError?.(workerId, error);
    });
    this.workers.set(workerId, entry);
  }
}
