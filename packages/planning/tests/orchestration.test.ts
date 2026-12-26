import { describe, expect, it } from "vitest";
import {
  evaluateTaskReadiness,
  findDownstreamTasks,
  findRunnableTasks,
  type PlannedTask,
  type TypedDependency
} from "../src/index.js";

describe("KDI local-blocking orchestration", () => {
  const tasks: PlannedTask[] = [
    { id: "landing", status: "PENDING" },
    { id: "design", status: "PENDING" },
    { id: "auth", status: "PENDING" },
    { id: "account-ui", status: "PENDING" },
    { id: "auth-tests", status: "PENDING" }
  ];
  const deps: TypedDependency[] = [
    { prerequisiteId: "auth", dependentId: "account-ui", kind: "HARD" },
    { prerequisiteId: "account-ui", dependentId: "auth-tests", kind: "HARD" }
  ];

  it("blocks only the question's affected branch while independent work continues", () => {
    const questions = [{ questionId: "Q-AUTH", affectedTaskIds: ["auth"], status: "OPEN" as const }];
    expect(findRunnableTasks(tasks, deps, questions)).toEqual(["design", "landing"]);
    expect(evaluateTaskReadiness(tasks[2]!, tasks, deps, questions).blockers).toContain("QUESTION:Q-AUTH");
    expect(evaluateTaskReadiness(tasks[3]!, tasks, deps, questions).ready).toBe(false);
  });

  it("unblocks the branch after the question is answered", () => {
    const questions = [{ questionId: "Q-AUTH", affectedTaskIds: ["auth"], status: "ANSWERED" as const }];
    expect(findRunnableTasks(tasks, deps, questions)).toEqual(["auth", "design", "landing"]);
  });

  it("allows explicit soft assumptions and ignores informational edges", () => {
    const task = { id: "content", status: "PENDING" as const };
    const dependencies: TypedDependency[] = [
      { prerequisiteId: "unknown-review", dependentId: "content", kind: "SOFT", assumptionApproved: true },
      { prerequisiteId: "unknown-note", dependentId: "content", kind: "INFORMATIONAL" }
    ];
    expect(evaluateTaskReadiness(task, [task], dependencies, []).ready).toBe(true);
  });

  it("does not allow a hard dependency to proceed when its prerequisite failed", () => {
    const task = { id: "publish", status: "PENDING" as const };
    const prerequisite = { id: "build", status: "FAILED" as const };
    const result = evaluateTaskReadiness(task, [task, prerequisite], [
      { prerequisiteId: "build", dependentId: "publish", kind: "HARD" }
    ], []);
    expect(result.ready).toBe(false);
    expect(result.blockers).toContain("DEPENDENCY_FAILED:build");
  });

  it("returns downstream tasks without including informational links", () => {
    expect(findDownstreamTasks("auth", [
      ...deps,
      { prerequisiteId: "auth", dependentId: "analytics", kind: "INFORMATIONAL" }
    ])).toEqual(["account-ui", "auth-tests"]);
  });
});
