/**
 * KDI's local-blocking scheduler primitives.
 *
 * A question blocks only its explicitly affected tasks. Downstream work is
 * naturally held by its dependency edges; independent DAG branches remain
 * eligible to run.
 */

export type DependencyKind = "HARD" | "SOFT" | "INFORMATIONAL";
export type DependencyCondition = "SUCCESS" | "COMPLETION";
export type PlannedTaskStatus =
  | "PENDING" | "READY" | "RUNNING" | "BLOCKED" | "COMPLETED" | "FAILED" | "CANCELLED";

export interface PlannedTask {
  id: string;
  status: PlannedTaskStatus;
}

export interface TypedDependency {
  prerequisiteId: string;
  dependentId: string;
  kind: DependencyKind;
  condition?: DependencyCondition;
  /** True only when a reversible, documented assumption is explicitly allowed. */
  assumptionApproved?: boolean;
}

export interface TaskQuestionBlocker {
  questionId: string;
  affectedTaskIds: readonly string[];
  status: "OPEN" | "ANSWERED" | "CANCELLED";
}

export interface TaskReadiness {
  taskId: string;
  ready: boolean;
  blockers: string[];
}

const terminalFailure = new Set<PlannedTaskStatus>(["FAILED", "CANCELLED"]);

export function evaluateTaskReadiness(
  task: PlannedTask,
  tasks: readonly PlannedTask[],
  dependencies: readonly TypedDependency[],
  questions: readonly TaskQuestionBlocker[]
): TaskReadiness {
  const blockers: string[] = [];
  const taskById = new Map(tasks.map((item) => [item.id, item]));

  for (const question of questions) {
    if (question.status === "OPEN" && question.affectedTaskIds.includes(task.id)) {
      blockers.push(`QUESTION:${question.questionId}`);
    }
  }

  for (const dependency of dependencies) {
    if (dependency.dependentId !== task.id || dependency.kind === "INFORMATIONAL") continue;
    if (dependency.kind === "SOFT" && dependency.assumptionApproved) continue;

    const prerequisite = taskById.get(dependency.prerequisiteId);
    if (!prerequisite) {
      blockers.push(`MISSING_DEPENDENCY:${dependency.prerequisiteId}`);
      continue;
    }

    if (dependency.condition === "COMPLETION") {
      if (!["COMPLETED", "FAILED", "CANCELLED"].includes(prerequisite.status)) {
        blockers.push(`DEPENDENCY_INCOMPLETE:${dependency.prerequisiteId}`);
      }
    } else if (prerequisite.status !== "COMPLETED") {
      blockers.push(
        terminalFailure.has(prerequisite.status)
          ? `DEPENDENCY_FAILED:${dependency.prerequisiteId}`
          : `DEPENDENCY_PENDING:${dependency.prerequisiteId}`
      );
    }
  }

  return { taskId: task.id, ready: blockers.length === 0, blockers };
}

/**
 * Returns independently runnable tasks in stable priority-independent order.
 * Only PENDING/READY tasks are candidates; running and terminal tasks are not.
 */
export function findRunnableTasks(
  tasks: readonly PlannedTask[],
  dependencies: readonly TypedDependency[],
  questions: readonly TaskQuestionBlocker[]
): string[] {
  return tasks
    .filter((task) => task.status === "PENDING" || task.status === "READY")
    .filter((task) => evaluateTaskReadiness(task, tasks, dependencies, questions).ready)
    .map((task) => task.id)
    .sort();
}

/** Returns all downstream tasks reachable from a blocked task. */
export function findDownstreamTasks(
  taskId: string,
  dependencies: readonly TypedDependency[]
): string[] {
  const adjacency = new Map<string, Set<string>>();
  for (const edge of dependencies) {
    if (edge.kind === "INFORMATIONAL") continue;
    const outgoing = adjacency.get(edge.prerequisiteId) ?? new Set<string>();
    outgoing.add(edge.dependentId);
    adjacency.set(edge.prerequisiteId, outgoing);
  }

  const visited = new Set<string>();
  const queue = [...(adjacency.get(taskId) ?? [])].sort();
  while (queue.length > 0) {
    const next = queue.shift()!;
    if (visited.has(next)) continue;
    visited.add(next);
    for (const child of [...(adjacency.get(next) ?? [])].sort()) {
      if (!visited.has(child)) queue.push(child);
    }
  }
  return [...visited].sort();
}
