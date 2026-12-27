export interface DashboardTask { id: string; status: string; }
export interface DashboardAgent { id: string; status: string; taskId?: string; }
export interface DashboardFunction { id: string; title: string; taskIds: readonly string[]; }
export interface DashboardInput {
  projectId: string;
  capturedAt: string;
  functions: readonly DashboardFunction[];
  tasks: readonly DashboardTask[];
  agents: readonly DashboardAgent[];
}
export interface DashboardSnapshot {
  projectId: string;
  capturedAt: string;
  totals: { functions: number; tasks: number; agents: number; runningTasks: number; blockedTasks: number; waitingAgents: number };
  functions: Array<DashboardFunction & { taskCounts: Record<string, number> }>;
}
export function buildDashboardSnapshot(input: DashboardInput): DashboardSnapshot {
  if (!input.projectId.trim() || !Number.isFinite(Date.parse(input.capturedAt))) throw new Error("INVALID_DASHBOARD_INPUT");
  const taskIds = new Set(input.tasks.map((task) => task.id));
  const functionIds = new Set<string>();
  for (const fn of input.functions) {
    if (!fn.id.trim() || !fn.title.trim() || functionIds.has(fn.id)) throw new Error("INVALID_DASHBOARD_FUNCTION");
    functionIds.add(fn.id);
    if (new Set(fn.taskIds).size !== fn.taskIds.length || fn.taskIds.some((id) => !taskIds.has(id))) {
      throw new Error("DASHBOARD_FUNCTION_TASK_REFERENCE_INVALID");
    }
  }
  const count = (status: string, ids?: readonly string[]) => input.tasks.filter((task) =>
    (!ids || ids.includes(task.id)) && task.status === status).length;
  return {
    projectId: input.projectId,
    capturedAt: input.capturedAt,
    totals: {
      functions: input.functions.length,
      tasks: input.tasks.length,
      agents: input.agents.length,
      runningTasks: count("running"),
      blockedTasks: count("blocked"),
      waitingAgents: input.agents.filter((agent) => ["queued", "waiting", "paused"].includes(agent.status)).length
    },
    functions: input.functions.map((fn) => ({
      ...fn,
      taskCounts: Object.fromEntries(["pending", "ready", "running", "blocked", "completed", "failed"]
        .map((status) => [status, count(status, fn.taskIds)]))
    }))
  };
}
