export interface AgentJobLease {
  jobId: string;
  workerId: string;
  tenantId: string;
  projectId: string;
  workflowRunId: string;
  taskId: string;
  agentProfileId: string;
  attemptNumber: number;
  maxAttempts: number;
  leaseToken: string;
  payload: unknown;
}

export interface AgentJobFailure {
  code: string;
  retryable: boolean;
}

export interface AgentJobStore {
  /** Must atomically claim one eligible job and issue a fresh fencing token. */
  claimNext(workerId: string, leaseMs: number): Promise<AgentJobLease | null>;
  /** Must compare both job ID and fencing token; false means this worker lost ownership. */
  heartbeat(lease: AgentJobLease, leaseMs: number): Promise<boolean>;
  /** Must be conditional on the same fencing token. */
  complete(lease: AgentJobLease, result: unknown): Promise<void>;
  /** Must be conditional on the same fencing token and enforce maxAttempts. */
  fail(lease: AgentJobLease, failure: AgentJobFailure): Promise<void>;
}

export interface AgentJobHandler {
  execute(lease: AgentJobLease, signal: AbortSignal): Promise<unknown>;
}

export interface AgentWorkerOptions {
  workerId: string;
  leaseMs: number;
  heartbeatMs: number;
}

export type AgentWorkerOutcome =
  | { status: "idle" }
  | { status: "completed"; jobId: string }
  | { status: "failed"; jobId: string; code: string }
  | { status: "lease_lost"; jobId: string };

function safeFailureCode(error: unknown): string {
  if (error instanceof Error && /^[A-Z0-9_]{2,80}$/.test(error.message)) return error.message;
  return "AGENT_JOB_EXECUTION_FAILED";
}

/**
 * Runs one leased job. Persistence adapters must implement atomic claim and
 * fencing-token checks; this coordinator never treats a stale worker as owner.
 * The worker is deliberately single-job per instance. Parallelism is provided
 * by multiple independently identified worker instances.
 */
export class AgentLeaseWorker {
  private activeController: AbortController | undefined;
  private stopped = false;
  private loopRunning = false;
  private wakeLoop: (() => void) | undefined;

  constructor(
    private readonly store: AgentJobStore,
    private readonly handler: AgentJobHandler,
    private readonly options: AgentWorkerOptions
  ) {
    if (!options.workerId.trim() || options.workerId.length > 160) {
      throw new Error("INVALID_AGENT_WORKER_ID");
    }
    if (!Number.isSafeInteger(options.leaseMs) || options.leaseMs < 3_000 || options.leaseMs > 300_000) {
      throw new Error("INVALID_AGENT_LEASE_DURATION");
    }
    if (!Number.isSafeInteger(options.heartbeatMs) ||
      options.heartbeatMs < 1_000 ||
      options.heartbeatMs >= options.leaseMs / 2) {
      throw new Error("INVALID_AGENT_HEARTBEAT_INTERVAL");
    }
  }

  async runOnce(): Promise<AgentWorkerOutcome> {
    if (this.stopped) throw new Error("AGENT_WORKER_STOPPED");
    if (this.activeController) throw new Error("AGENT_WORKER_ALREADY_RUNNING");

    const lease = await this.store.claimNext(this.options.workerId, this.options.leaseMs);
    if (!lease) return { status: "idle" };

    const controller = new AbortController();
    this.activeController = controller;
    let leaseLost = false;
    let heartbeatInFlight: Promise<void> | undefined;

    const heartbeat = setInterval(() => {
      if (heartbeatInFlight || leaseLost || controller.signal.aborted) return;
      // Keep the promise so completion/failure cannot race an outstanding lease renewal.
      heartbeatInFlight = this.store.heartbeat(lease, this.options.leaseMs)
        .then((owned) => {
          if (!owned) {
            leaseLost = true;
            controller.abort(new Error("AGENT_LEASE_LOST"));
          }
        })
        .catch(() => {
          leaseLost = true;
          controller.abort(new Error("AGENT_LEASE_HEARTBEAT_FAILED"));
        })
        .finally(() => {
          heartbeatInFlight = undefined;
        });
    }, this.options.heartbeatMs);

    const settleHeartbeat = async (): Promise<void> => {
      const pending = heartbeatInFlight;
      if (pending) await pending;
    };

    try {
      const result = await this.handler.execute(lease, controller.signal);
      clearInterval(heartbeat);
      await settleHeartbeat();
      if (leaseLost || controller.signal.aborted) {
        return { status: "lease_lost", jobId: lease.jobId };
      }
      await this.store.complete(lease, result);
      return { status: "completed", jobId: lease.jobId };
    } catch (error) {
      clearInterval(heartbeat);
      await settleHeartbeat();
      if (leaseLost) return { status: "lease_lost", jobId: lease.jobId };
      const code = safeFailureCode(error);
      try {
        await this.store.fail(lease, { code, retryable: code !== "AGENT_EXECUTION_CANCELLED" });
      } catch {
        // A failed acknowledgement is not proof that the lease is still owned.
        return { status: "lease_lost", jobId: lease.jobId };
      }
      return { status: "failed", jobId: lease.jobId, code };
    } finally {
      clearInterval(heartbeat);
      this.activeController = undefined;
    }
  }

  /**
   * Polls durable storage until stop() is called. Multiple processes scale out
   * safely because the database claim operation is atomic and fenced.
   */
  async runLoop(idlePollMs = 1_000): Promise<void> {
    if (!Number.isSafeInteger(idlePollMs) || idlePollMs < 100 || idlePollMs > 30_000) {
      throw new Error("INVALID_AGENT_WORKER_POLL_INTERVAL");
    }
    if (this.loopRunning) throw new Error("AGENT_WORKER_LOOP_ALREADY_RUNNING");
    if (this.stopped) throw new Error("AGENT_WORKER_STOPPED");

    this.loopRunning = true;
    try {
      while (!this.stopped) {
        const outcome = await this.runOnce();
        if (outcome.status !== "idle" || this.stopped) continue;

        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            this.wakeLoop = undefined;
            resolve();
          }, idlePollMs);
          this.wakeLoop = () => {
            clearTimeout(timer);
            this.wakeLoop = undefined;
            resolve();
          };
        });
      }
    } finally {
      this.loopRunning = false;
    }
  }

  stop(): void {
    this.stopped = true;
    this.wakeLoop?.();
    this.activeController?.abort(new Error("AGENT_EXECUTION_CANCELLED"));
  }
}
