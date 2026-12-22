import type { ProviderRegistry } from "@karmester/ai";
import { AgentRuntime } from "./runtime.js";
import type { AgentJobHandler, AgentJobLease } from "./lease-worker.js";
import { ToolRegistry } from "./tool-registry.js";

interface AgentJobPayload {
  task: {
    title: string;
    description: string;
    input: Record<string, unknown>;
    budget: Record<string, unknown>;
  };
  agentProfile: {
    allowedTools: string[];
    permissionScopes: string[];
    allowedProviders: string[];
    contextBudgetTokens: number;
    outputTokens: number;
    maxEstimatedCostMicros: number | string | null;
    requireStructuredOutput: boolean;
    allowSideEffects: boolean;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedPositiveInteger(value: unknown, fallback: number, maximum: number): number {
  return Number.isSafeInteger(value) && Number(value) > 0
    ? Math.min(Number(value), maximum)
    : fallback;
}

function parsePayload(value: unknown): AgentJobPayload {
  if (!isRecord(value) || !isRecord(value.task) || !isRecord(value.agentProfile)) {
    throw new Error("INVALID_AGENT_JOB_PAYLOAD");
  }
  const task = value.task;
  const profile = value.agentProfile;
  if (typeof task.title !== "string" || typeof task.description !== "string" ||
    !isRecord(task.input) || !isRecord(task.budget) ||
    !Array.isArray(profile.allowedTools) || !profile.allowedTools.every((x) => typeof x === "string") ||
    !Array.isArray(profile.permissionScopes) || !profile.permissionScopes.every((x) => typeof x === "string") ||
    !Array.isArray(profile.allowedProviders) || !profile.allowedProviders.every((x) => typeof x === "string") ||
    typeof profile.requireStructuredOutput !== "boolean" ||
    typeof profile.allowSideEffects !== "boolean") {
    throw new Error("INVALID_AGENT_JOB_PAYLOAD");
  }

  return {
    task: {
      title: task.title,
      description: task.description,
      input: task.input,
      budget: task.budget
    },
    agentProfile: {
      allowedTools: profile.allowedTools,
      permissionScopes: profile.permissionScopes,
      allowedProviders: profile.allowedProviders,
      contextBudgetTokens: boundedPositiveInteger(profile.contextBudgetTokens, 32_000, 500_000),
      outputTokens: boundedPositiveInteger(profile.outputTokens, 4_000, 64_000),
      maxEstimatedCostMicros: typeof profile.maxEstimatedCostMicros === "number" ||
        typeof profile.maxEstimatedCostMicros === "string"
        ? profile.maxEstimatedCostMicros
        : null,
      requireStructuredOutput: profile.requireStructuredOutput,
      allowSideEffects: profile.allowSideEffects
    }
  };
}

/**
 * Connects a durable claimed task to AgentRuntime. Provider adapters and tools
 * remain injected; the database payload supplies only the tenant-approved
 * profile policy and task input.
 */
export class AgentRuntimeJobHandler implements AgentJobHandler {
  constructor(
    private readonly providerRegistry: ProviderRegistry,
    private readonly toolRegistry: ToolRegistry,
    private readonly systemInstruction: string,
    private readonly runtime = new AgentRuntime()
  ) {
    if (!systemInstruction.trim()) throw new Error("AGENT_SYSTEM_INSTRUCTION_REQUIRED");
  }

  async execute(lease: AgentJobLease, signal: AbortSignal): Promise<unknown> {
    const payload = parsePayload(lease.payload);
    const profile = payload.agentProfile;
    const budget = payload.task.budget;
    const maxEstimatedCostMicros = profile.maxEstimatedCostMicros === null
      ? undefined
      : Number(profile.maxEstimatedCostMicros);
    if (maxEstimatedCostMicros !== undefined &&
      (!Number.isSafeInteger(maxEstimatedCostMicros) || maxEstimatedCostMicros < 0)) {
      throw new Error("INVALID_AGENT_COST_BUDGET");
    }

    return this.runtime.run({
      providerRegistry: this.providerRegistry,
      toolRegistry: this.toolRegistry,
      contextSegments: [
        {
          id: `task-${lease.taskId}`,
          kind: "task",
          text: `Task: ${payload.task.title}\nDescription: ${payload.task.description}\nInput:\n${JSON.stringify(payload.task.input)}`,
          priority: 100
        }
      ],
      contextBudgetTokens: profile.contextBudgetTokens,
      maxTotalInputTokens: boundedPositiveInteger(
        budget.maxTotalInputTokens,
        profile.contextBudgetTokens * 7,
        3_500_000
      ),
      maxTotalOutputTokens: boundedPositiveInteger(
        budget.maxTotalOutputTokens,
        profile.outputTokens,
        64_000
      ),
      maxDurationMs: boundedPositiveInteger(budget.maxDurationMs, 900_000, 3_600_000),
      systemInstruction: this.systemInstruction,
      taskInstruction: `Complete the task "${payload.task.title}" using only the supplied project context and permitted tools.`,
      modelSelection: {
        outputTokens: profile.outputTokens,
        allowedProviders: profile.allowedProviders,
        requireStructuredOutput: profile.requireStructuredOutput,
        requiredCapabilities: ["text"],
        maxEstimatedCostMicros
      },
      toolContext: {
        tenantId: lease.tenantId,
        projectId: lease.projectId,
        workflowRunId: lease.workflowRunId,
        taskId: lease.taskId,
        agentRunId: lease.jobId,
        workerId: lease.workerId,
        signal
      },
      toolPolicy: {
        allowedTools: new Set(profile.allowedTools),
        allowedPermissionScopes: new Set(profile.permissionScopes),
        allowSideEffects: profile.allowSideEffects
      },
      signal
    });
  }
}
