export type FindingSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
export interface SupervisionTask {
  id: string; status: string; updatedAt: string; dueAt?: string;
}
export interface SupervisionAgent {
  id: string; status: string; heartbeatAt?: string;
}
export interface SupervisionSnapshot {
  projectId: string;
  capturedAt: string;
  tasks: readonly SupervisionTask[];
  agents: readonly SupervisionAgent[];
  openCriticalGateIds: readonly string[];
  pendingApprovalIds: readonly string[];
}
export interface SupervisionPolicy {
  staleTaskMs: number;
  staleAgentMs: number;
  overdueGraceMs: number;
}
export interface SupervisionFinding {
  key: string;
  severity: FindingSeverity;
  sourceId: string;
  code: string;
  message: string;
  suggestedAction: string;
}
function elapsed(now: number, value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? Math.max(0, now - parsed) : null;
}
export function evaluateSupervision(
  snapshot: SupervisionSnapshot,
  policy: SupervisionPolicy
): SupervisionFinding[] {
  const now = Date.parse(snapshot.capturedAt);
  if (!snapshot.projectId.trim() || !Number.isFinite(now) ||
    !Number.isFinite(policy.staleTaskMs) || policy.staleTaskMs < 1 ||
    !Number.isFinite(policy.staleAgentMs) || policy.staleAgentMs < 1 ||
    !Number.isFinite(policy.overdueGraceMs) || policy.overdueGraceMs < 0) {
    throw new Error("INVALID_SUPERVISION_INPUT");
  }
  const findings: SupervisionFinding[] = [];
  for (const task of snapshot.tasks) {
    const age = elapsed(now, task.updatedAt);
    if (task.status === "running" && age !== null && age >= policy.staleTaskMs) {
      findings.push({ key: "task-stale:" + task.id, severity: "HIGH", sourceId: task.id,
        code: "TASK_HEARTBEAT_STALE", message: "A running task has not reported progress within the configured interval.",
        suggestedAction: "Inspect the worker lease; recover only after verifying ownership and checkpoint state." });
    }
    const due = task.dueAt ? Date.parse(task.dueAt) : NaN;
    if (!["completed", "cancelled", "skipped"].includes(task.status) && Number.isFinite(due) &&
      now > due + policy.overdueGraceMs) {
      findings.push({ key: "task-overdue:" + task.id, severity: "MEDIUM", sourceId: task.id,
        code: "TASK_OVERDUE", message: "A non-terminal task is past its due time.",
        suggestedAction: "Re-evaluate priority, dependencies and the delivery estimate." });
    }
  }
  for (const agent of snapshot.agents) {
    const age = elapsed(now, agent.heartbeatAt);
    if (agent.status === "running" && (age === null || age >= policy.staleAgentMs)) {
      findings.push({ key: "agent-stale:" + agent.id, severity: "CRITICAL", sourceId: agent.id,
        code: "AGENT_HEARTBEAT_STALE", message: "A running agent has a missing or stale heartbeat.",
        suggestedAction: "Fence the expired lease before retrying the agent run." });
    }
  }
  for (const id of snapshot.openCriticalGateIds) findings.push({
    key: "gate-open:" + id, severity: "CRITICAL", sourceId: id, code: "CRITICAL_GATE_OPEN",
    message: "A critical readiness gate remains open.", suggestedAction: "Resolve the gate with auditable evidence or an authorized human decision."
  });
  for (const id of snapshot.pendingApprovalIds) findings.push({
    key: "approval-pending:" + id, severity: "MEDIUM", sourceId: id, code: "APPROVAL_PENDING",
    message: "A workflow is waiting for human approval.", suggestedAction: "Notify an authorized reviewer; do not auto-approve."
  });
  const severityOrder: Record<FindingSeverity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  return findings.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity] || a.key.localeCompare(b.key));
}
