import { describe, expect, it } from "vitest";
import { findReadyNodes, validateDag } from "../src/dag.js";
import { assertTaskTransition, canTransitionTask, retryDelayMs } from "../src/state-machine.js";

describe("dependency DAG", () => {
  it("returns a deterministic topological order", () => {
    const result = validateDag(
      [{ id: "build" }, { id: "test" }, { id: "lint" }, { id: "package" }],
      [
        { prerequisiteId: "lint", dependentId: "package" },
        { prerequisiteId: "build", dependentId: "package" },
        { prerequisiteId: "test", dependentId: "package" }
      ]
    );

    expect(result.valid).toBe(true);
    expect(result.topologicalOrder).toEqual(["build", "lint", "test", "package"]);
  });

  it("rejects cycles, self-dependencies and unknown references", () => {
    const cycle = validateDag(
      [{ id: "a" }, { id: "b" }, { id: "c" }],
      [
        { prerequisiteId: "a", dependentId: "b" },
        { prerequisiteId: "b", dependentId: "c" },
        { prerequisiteId: "c", dependentId: "a" }
      ]
    );
    expect(cycle.valid).toBe(false);
    expect(cycle.cycleNodeIds).toEqual(["a", "b", "c"]);

    const invalid = validateDag(
      [{ id: "a" }],
      [
        { prerequisiteId: "a", dependentId: "a" },
        { prerequisiteId: "missing", dependentId: "a" }
      ]
    );
    expect(invalid.valid).toBe(false);
    expect(invalid.errors).toHaveLength(2);
  });

  it("makes only dependency-satisfied tasks ready", () => {
    const nodes = [{ id: "spec" }, { id: "api" }, { id: "ui" }];
    const edges = [
      { prerequisiteId: "spec", dependentId: "api" },
      { prerequisiteId: "spec", dependentId: "ui" }
    ];
    expect(findReadyNodes(nodes, edges, new Set())).toEqual(["spec"]);
    expect(findReadyNodes(nodes, edges, new Set(["spec"]))).toEqual(["api", "ui"]);
  });
});

describe("task state machine", () => {
  it("blocks execution until dependencies are complete", () => {
    expect(canTransitionTask("pending", "ready", { dependenciesComplete: false })).toBe(false);
    expect(canTransitionTask("pending", "ready", { dependenciesComplete: true })).toBe(true);
  });

  it("requires explicit approval before resuming an approval-gated task", () => {
    expect(canTransitionTask("awaiting_approval", "ready", { approvalGranted: false })).toBe(false);
    expect(canTransitionTask("awaiting_approval", "ready", { approvalGranted: true })).toBe(true);
  });

  it("enforces retry budgets and terminal states", () => {
    expect(canTransitionTask("failed", "ready", { attempts: 2, maxAttempts: 3 })).toBe(true);
    expect(canTransitionTask("failed", "ready", { attempts: 3, maxAttempts: 3 })).toBe(false);
    expect(canTransitionTask("completed", "ready", { attempts: 0, maxAttempts: 3 })).toBe(false);
    expect(() => assertTaskTransition("completed", "running")).toThrow();
  });

  it("uses capped exponential retry backoff", () => {
    expect(retryDelayMs(1)).toBe(1_000);
    expect(retryDelayMs(3)).toBe(4_000);
    expect(retryDelayMs(10)).toBe(300_000);
  });
});
