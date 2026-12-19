export type TaskStatus =
  | "pending"
  | "ready"
  | "running"
  | "blocked"
  | "awaiting_approval"
  | "completed"
  | "failed"
  | "cancelled"
  | "skipped";

export interface TransitionContext {
  dependenciesComplete?: boolean;
  approvalGranted?: boolean;
  attempts?: number;
  maxAttempts?: number;
}

const TERMINAL_STATUSES = new Set<TaskStatus>(["completed", "cancelled", "skipped"]);

/**
 * State transitions are explicit and fail closed. Callers must provide the
 * dependency/approval/retry facts needed for transitions that require them.
 */
export function canTransitionTask(
  current: TaskStatus,
  next: TaskStatus,
  context: TransitionContext = {}
): boolean {
  if (current === next || TERMINAL_STATUSES.has(current)) return false;

  if (next === "cancelled") return true;

  switch (current) {
    case "pending":
    case "blocked":
      return next === "ready" && context.dependenciesComplete === true;
    case "ready":
      return next === "running" || (next === "blocked" && context.dependenciesComplete === false);
    case "running":
      return next === "completed" || next === "failed" || next === "awaiting_approval";
    case "failed":
      return next === "ready" &&
        (context.attempts ?? 0) < (context.maxAttempts ?? 0);
    case "awaiting_approval":
      return (next === "ready" && context.approvalGranted === true) ||
        (next === "blocked" && context.approvalGranted === false);
    default:
      return false;
  }
}

export function assertTaskTransition(
  current: TaskStatus,
  next: TaskStatus,
  context: TransitionContext = {}
): void {
  if (!canTransitionTask(current, next, context)) {
    throw new Error(`Invalid task transition: ${current} -> ${next}`);
  }
}

/** Deterministic capped exponential backoff; jitter is applied by the worker. */
export function retryDelayMs(
  attempt: number,
  baseDelayMs = 1_000,
  maximumDelayMs = 300_000
): number {
  if (!Number.isSafeInteger(attempt) || attempt < 1) {
    throw new Error("Attempt number must be a positive safe integer.");
  }
  if (baseDelayMs < 0 || maximumDelayMs < baseDelayMs) {
    throw new Error("Retry delay bounds are invalid.");
  }

  return Math.min(maximumDelayMs, baseDelayMs * 2 ** (attempt - 1));
}
