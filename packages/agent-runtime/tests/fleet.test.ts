import { describe, expect, it, vi } from "vitest";
import { AgentFleet } from "../src/fleet.js";
import type { AgentJobHandler, AgentJobLease, AgentJobStore } from "../src/lease-worker.js";

class IdleStore implements AgentJobStore {
  async claimNext(_workerId: string, _leaseMs: number): Promise<AgentJobLease | null> { return null; }
  async heartbeat(): Promise<boolean> { return true; }
  async complete(): Promise<void> {}
  async fail(): Promise<void> {}
}
const handler: AgentJobHandler = { async execute() { return {}; } };

describe("dynamic agent fleet", () => {
  it("scales workers up and down without sharing worker identities", async () => {
    const created: string[] = [];
    const fleet = new AgentFleet((workerId) => {
      created.push(workerId);
      return new IdleStore();
    }, handler, {
      workerIdPrefix: "tenant-a",
      maxWorkers: 4,
      initialWorkers: 1,
      leaseMs: 10_000,
      heartbeatMs: 1_000,
      idlePollMs: 100
    });
    await fleet.start();
    expect(fleet.snapshot().activeWorkers).toBe(1);
    const expanded = await fleet.resize(3);
    expect(expanded.activeWorkers).toBe(3);
    expect(new Set(created).size).toBe(3);
    const reduced = await fleet.resize(1);
    expect(reduced.activeWorkers).toBe(1);
    await fleet.stop();
    expect(fleet.snapshot().activeWorkers).toBe(0);
    expect(fleet.snapshot().desiredWorkers).toBe(0);
  });

  it("rejects unsafe capacity and invalid timing configuration", async () => {
    const create = () => new AgentFleet(() => new IdleStore(), handler, {
      workerIdPrefix: "fleet", maxWorkers: 2, leaseMs: 5_000, heartbeatMs: 2_500
    });
    expect(create).toThrow("INVALID_AGENT_FLEET_OPTIONS");
    const fleet = new AgentFleet(() => new IdleStore(), handler, {
      workerIdPrefix: "fleet", maxWorkers: 2, leaseMs: 10_000, heartbeatMs: 1_000
    });
    await expect(fleet.resize(3)).rejects.toThrow("AGENT_FLEET_SIZE_OUT_OF_RANGE");
  });
});
