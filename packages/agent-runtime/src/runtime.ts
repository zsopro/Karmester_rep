import {
  buildContextPacket,
  estimateModelCostMicros,
  estimateTokens,
  redactSecrets,
  selectModel,
  type ContextSegment,
  type ModelProviderAdapter,
  type ModelSelectionRequest,
  type ProviderRegistry
} from "@karmester/ai";
import {
  ToolRegistry,
  type ToolExecutionContext,
  type ToolExecutionPolicy
} from "./tool-registry.js";

export interface AgentRuntimeRequest {
  providerRegistry: ProviderRegistry;
  toolRegistry: ToolRegistry;
  contextSegments: readonly ContextSegment[];
  contextBudgetTokens: number;
  maxTotalInputTokens?: number;
  maxTotalOutputTokens?: number;
  maxDurationMs?: number;
  systemInstruction: string;
  taskInstruction: string;
  modelSelection: Omit<ModelSelectionRequest, "inputTokens">;
  toolContext: ToolExecutionContext;
  toolPolicy: ToolExecutionPolicy;
  maxToolRounds?: number;
  temperature?: number;
  signal?: AbortSignal;
}

export interface AgentRuntimeResult {
  output: string;
  providerId: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostMicros: number;
  contextHash: string;
  toolCallsExecuted: number;
  finishReason: "completed" | "length";
  redactionCount: number;
}

/**
 * Executes one agent turn sequence. Model-proposed tool calls are untrusted:
 * every call is checked by ToolRegistry before any executor is invoked.
 */
export class AgentRuntime {
  async run(request: AgentRuntimeRequest): Promise<AgentRuntimeResult> {
    const maxToolRounds = request.maxToolRounds ?? 6;
    if (!Number.isSafeInteger(maxToolRounds) || maxToolRounds < 0 || maxToolRounds > 12) {
      throw new Error("INVALID_AGENT_TOOL_ROUND_LIMIT");
    }
    const maxDurationMs = request.maxDurationMs ?? 900_000;
    const maxTotalInputTokens = request.maxTotalInputTokens ?? request.contextBudgetTokens * (maxToolRounds + 1);
    const maxTotalOutputTokens = request.maxTotalOutputTokens ?? request.modelSelection.outputTokens;
    if (!Number.isSafeInteger(maxDurationMs) || maxDurationMs < 1 || maxDurationMs > 3_600_000) {
      throw new Error("INVALID_AGENT_DURATION_BUDGET");
    }
    if (!Number.isSafeInteger(maxTotalInputTokens) || maxTotalInputTokens < 1 ||
      !Number.isSafeInteger(maxTotalOutputTokens) || maxTotalOutputTokens < 1) {
      throw new Error("INVALID_AGENT_TOKEN_BUDGET");
    }
    const startedAt = Date.now();
    const assertWithinBudget = (): void => {
      if (request.signal?.aborted) throw new Error("AGENT_EXECUTION_CANCELLED");
      if (Date.now() - startedAt > maxDurationMs) throw new Error("AGENT_TIME_BUDGET_EXCEEDED");
    };

    const systemInstruction = redactSecrets(request.systemInstruction);
    const taskInstruction = redactSecrets(request.taskInstruction);
    const systemTokens = estimateTokens(systemInstruction.text);
    const context = buildContextPacket([
      {
        id: "runtime-system-instruction",
        kind: "security_policy",
        text: systemInstruction.text,
        priority: 100_000,
        immutable: true
      },
      {
        id: "runtime-task-instruction",
        kind: "task",
        text: taskInstruction.text,
        priority: 100_000,
        immutable: true
      },
      ...request.contextSegments
    ], {
      maxTokens: request.contextBudgetTokens - systemTokens
    });
    const totalInputEstimate = context.estimatedTokens + systemTokens;
    const models = await request.providerRegistry.listModels();
    const selection = selectModel(models, {
      ...request.modelSelection,
      inputTokens: totalInputEstimate
    });
    const provider = request.providerRegistry.get(selection.model.provider);
    let inputTokens = 0;
    let outputTokens = 0;
    let toolCallsExecuted = 0;
    let conversation = context.segments
      .map((segment) => `[${segment.kind}:${segment.id}]\n${segment.text}`)
      .join("\n\n");

    for (let round = 0; round <= maxToolRounds; round += 1) {
      assertWithinBudget();
      const remainingOutputTokens = maxTotalOutputTokens - outputTokens;
      if (remainingOutputTokens < 1) throw new Error("AGENT_OUTPUT_TOKEN_BUDGET_EXCEEDED");
      const response = await provider.generate({
        modelId: selection.model.id,
        systemInstruction: systemInstruction.text,
        input: conversation,
        maxOutputTokens: Math.min(request.modelSelection.outputTokens, remainingOutputTokens),
        temperature: request.temperature,
        responseFormat: "text",
        signal: request.signal
      });
      assertWithinBudget();
      if (
        !Number.isSafeInteger(response.inputTokens) || response.inputTokens < 0 ||
        !Number.isSafeInteger(response.outputTokens) || response.outputTokens < 0
      ) throw new Error("INVALID_PROVIDER_TOKEN_USAGE");
      if (response.finishReason === "provider_error") throw new Error("MODEL_PROVIDER_EXECUTION_FAILED");
      inputTokens += response.inputTokens;
      outputTokens += response.outputTokens;
      if (inputTokens > maxTotalInputTokens) throw new Error("AGENT_INPUT_TOKEN_BUDGET_EXCEEDED");
      if (outputTokens > maxTotalOutputTokens) throw new Error("AGENT_OUTPUT_TOKEN_BUDGET_EXCEEDED");
      const actualEstimatedCost = estimateModelCostMicros(selection.model, inputTokens, outputTokens);
      if (request.modelSelection.maxEstimatedCostMicros !== undefined &&
        actualEstimatedCost > request.modelSelection.maxEstimatedCostMicros) {
        throw new Error("AGENT_COST_BUDGET_EXCEEDED");
      }

      const toolCalls = response.toolCalls ?? [];
      if (toolCalls.length > 16) throw new Error("AGENT_TOOL_CALL_LIMIT_REACHED");
      if (toolCalls.length === 0) {
        if (response.finishReason === "tool_call") throw new Error("PROVIDER_RETURNED_EMPTY_TOOL_CALL");
        const finalOutput = redactSecrets(response.output);
        return {
          output: finalOutput.text,
          providerId: selection.model.provider,
          modelId: selection.model.id,
          inputTokens,
          outputTokens,
          estimatedCostMicros: estimateModelCostMicros(selection.model, inputTokens, outputTokens),
          contextHash: context.contextHash,
          toolCallsExecuted,
          finishReason: response.finishReason === "length" ? "length" : "completed",
          redactionCount: context.redactionCount + systemInstruction.redactionCount + taskInstruction.redactionCount + finalOutput.redactionCount
        };
      }

      if (round === maxToolRounds) throw new Error("AGENT_TOOL_ROUND_LIMIT_REACHED");
      for (const call of toolCalls) {
        assertWithinBudget();
        const toolOutput = await request.toolRegistry.execute(
          call.name,
          call.input,
          { ...request.toolContext, signal: request.signal },
          request.toolPolicy
        );
        assertWithinBudget();
        toolCallsExecuted += 1;
        const safeToolOutput = redactSecrets(JSON.stringify(toolOutput));
        conversation += `\n\n[tool-call:${call.name}]\n${safeToolOutput.text}`;
      }
    }

    throw new Error("AGENT_RUNTIME_UNREACHABLE_STATE");
  }
}

export type { ModelProviderAdapter };
