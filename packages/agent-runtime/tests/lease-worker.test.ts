import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AgentLeaseWorker,
  type AgentJobLease,
  type AgentJobStore
} from "../src/lease-worker.js";

const lease: AgentJobLease = {
  jobId: "job-1",
  workerId: "worker-1",
  tenantId: "tenant-1",
  projectId: "project-1",
  workflowRunId: "workflow-1",
  taskId: "task-1",
  agentProfileId: "profile-1",
  attemptNumber: 1,
  maxAttempts: 3,
  leaseToken: "fencing-token-1",
  payload: { instruction: "test" }
};

function createStore(overrides: Partial<AgentJobStore> = {}) {
  const store: AgentJobStore = {
    claimNext: vi.fn(async () => lease),
    heartbeat: vi.fn(async () => true),
    complete: vi.fn(async () => undefined),
    fail: vi.fn(async () => undefined),
    ...overrides
  };
  return store;
}

describe("AgentLeaseWorker", () => {
  afterEach(() => vi.useRealTimers());

  it("claims and completes a job with the same lease token", async () => {
    const store = createStore();
    const worker = new AgentLeaseWorker(store, {
      execute: async () => ({ output: "ok" })
    }, { workerId: "worker-1", leaseMs: 10_000, heartbeatMs: 2_000 });

    await expect(worker.runOnce()).resolves.toEqual({ status: "completed", jobId: "job-1" });
    expect(store.claimNext).toHaveBeenCalledWith("worker-1", 10_000);
    expect(store.complete).toHaveBeenCalledWith(lease, { output: "ok" });
  });

  it("returns idle when no job can be claimed", async () => {
    const store = createStore({ claimNext: vi.fn(async () => null) });
    const worker = new AgentLeaseWorker(store, {
      execute: async () => ({})
    }, { workerId: "worker-1", leaseMs: 10_000, heartbeatMs: 2_000 });

    await expect(worker.runOnce()).resolves.toEqual({ status: "idle" });
    expect(store.complete).not.toHaveBeenCalled();
  });

  it("records a sanitized failure code without leaking arbitrary error text", async () => {
    const store = createStore();
    const worker = new AgentLeaseWorker(store, {
      execute: async () => { throw new Error("secret token value must not be logged"); }
    }, { workerId: "worker-1", leaseMs: 10_000, heartbeatMs: 2_000 });

    await expect(worker.runOnce()).resolves.toEqual({
      status: "failed",
      jobId: "job-1",
      code: "AGENT_JOB_EXECUTION_FAILED"
    });
    expect(store.fail).toHaveBeenCalledWith(lease, {
      code: "AGENT_JOB_EXECUTION_FAILED",
      retryable: true
    });
  });

  it("aborts execution and refuses acknowledgement after losing its fencing lease", async () => {
    vi.useFakeTimers();
    const store = createStore({ heartbeat: vi.fn(async () => false) });
    let observedAbort = false;
    const worker = new AgentLeaseWorker(store, {
      execute: async (_job, signal) => new Promise((resolve) => {
        signal.addEventListener("abort", () => {
          observedAbort = true;
          resolve("late-result");
        }, { once: true });
      })
    }, { workerId: "worker-1", leaseMs: 10_000, heartbeatMs: 2_000 });

    const pending = worker.runOnce();
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(pending).resolves.toEqual({ status: "lease_lost", jobId: "job-1" });
    expect(observedAbort).toBe(true);
    expect(store.complete).not.toHaveBeenCalled();
    expect(store.fail).not.toHaveBeenCalled();
  });

  it("waits for an in-flight heartbeat before acknowledging completion", async () => {
    vi.useFakeTimers();
    let releaseHeartbeat!: (owned: boolean) => void;
    let releaseExecution!: (result: unknown) => void;
    let executionStarted!: () => void;
    const started = new Promise<void>((resolve) => { executionStarted = resolve; });
    const pendingHeartbeat = new Promise<boolean>((resolve) => {
      releaseHeartbeat = resolve;
    });
    const pendingExecution = new Promise<unknown>((resolve) => {
      releaseExecution = resolve;
    });
    const store = createStore({ heartbeat: vi.fn(() => pendingHeartbeat) });
    const worker = new AgentLeaseWorker(store, {
      execute: async () => {
        executionStarted();
        return pendingExecution;
      }
    }, { workerId: "worker-1", leaseMs: 10_000, heartbeatMs: 2_000 });

    const pending = worker.runOnce();
    await started;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(store.heartbeat).toHaveBeenCalledTimes(1);

    // The handler now completes while the lease renewal is still unresolved.
    releaseExecution({ output: "finished" });
    await Promise.resolve();
    await Promise.resolve();
    expect(store.complete).not.toHaveBeenCalled();

    releaseHeartbeat(true);
    await expect(pending).resolves.toEqual({ status: "completed", jobId: "job-1" });
    expect(store.complete).toHaveBeenCalledWith(lease, { output: "finished" });
  });

  it("rejects unsafe lease and heartbeat settings", () => {
    const store = createStore();
    const handler = { execute: async () => ({}) };
    expect(() => new AgentLeaseWorker(store, handler, {
      workerId: "worker", leaseMs: 2_000, heartbeatMs: 500
    })).toThrow("INVALID_AGENT_LEASE_DURATION");
    expect(() => new AgentLeaseWorker(store, handler, {
      workerId: "worker", leaseMs: 10_000, heartbeatMs: 5_000
    })).toThrow("INVALID_AGENT_HEARTBEAT_INTERVAL");
  });

  it("stops the polling loop promptly while idle", async () => {
    const store = createStore({ claimNext: vi.fn(async () => null) });
    const worker = new AgentLeaseWorker(store, {
      execute: async () => ({})
    }, { workerId: "worker-1", leaseMs: 10_000, heartbeatMs: 2_000 });

    const loop = worker.runLoop(5_000);
    await Promise.resolve();
    await Promise.resolve();
    worker.stop();
    await expect(loop).resolves.toBeUndefined();
    expect(store.claimNext).toHaveBeenCalledTimes(1);
  });

  it("stops future claims and aborts an active execution", async () => {
    const store = createStore();
    let aborted = false;
    const worker = new AgentLeaseWorker(store, {
      execute: async (_job, signal) => new Promise((resolve) => {
        signal.addEventListener("abort", () => {
          aborted = true;
          resolve("stopped");
        }, { once: true });
      })
    }, { workerId: "worker-1", leaseMs: 10_000, heartbeatMs: 2_000 });

    const pending = worker.runOnce();
    await Promise.resolve();
    worker.stop();
    await pending;
    expect(aborted).toBe(true);
    await expect(worker.runOnce()).rejects.toThrow("AGENT_WORKER_STOPPED");
  });
});
