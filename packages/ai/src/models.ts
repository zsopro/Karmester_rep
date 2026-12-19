export interface ModelDescriptor {
  id: string;
  provider: string;
  contextWindowTokens: number;
  maxOutputTokens: number;
  inputCostMicrosPerMillion: number;
  outputCostMicrosPerMillion: number;
  qualityScore: number;
  capabilities: readonly string[];
  supportsTools: boolean;
  supportsStructuredOutput: boolean;
  enabled: boolean;
}

export interface ModelSelectionRequest {
  inputTokens: number;
  outputTokens: number;
  requiredCapabilities?: readonly string[];
  allowedProviders?: readonly string[];
  requireTools?: boolean;
  requireStructuredOutput?: boolean;
  maxEstimatedCostMicros?: number;
}

export interface ModelSelection {
  model: ModelDescriptor;
  estimatedCostMicros: number;
}

/** Estimates provider cost in micro-USD using the model's published per-million rates. */
export function estimateModelCostMicros(
  model: ModelDescriptor,
  inputTokens: number,
  outputTokens: number
): number {
  if (
    !Number.isSafeInteger(inputTokens) || inputTokens < 0 ||
    !Number.isSafeInteger(outputTokens) || outputTokens < 0
  ) {
    throw new Error("TOKEN_COUNTS_MUST_BE_NON_NEGATIVE_INTEGERS");
  }

  return Math.ceil(
    (inputTokens * model.inputCostMicrosPerMillion +
      outputTokens * model.outputCostMicrosPerMillion) / 1_000_000
  );
}

/**
 * Deterministic capability/cost router. It never silently relaxes a required
 * capability or budget constraint; no eligible model means a hard failure.
 */
export function selectModel(
  models: readonly ModelDescriptor[],
  request: ModelSelectionRequest
): ModelSelection {
  const candidates = models
    .filter((model) => model.enabled)
    .filter((model) => model.contextWindowTokens >= request.inputTokens + request.outputTokens)
    .filter((model) => model.maxOutputTokens >= request.outputTokens)
    .filter((model) => (request.requiredCapabilities ?? []).every((capability) =>
      model.capabilities.includes(capability)
    ))
    .filter((model) => !request.allowedProviders || request.allowedProviders.includes(model.provider))
    .filter((model) => !request.requireTools || model.supportsTools)
    .filter((model) => !request.requireStructuredOutput || model.supportsStructuredOutput)
    .map((model) => ({
      model,
      estimatedCostMicros: estimateModelCostMicros(model, request.inputTokens, request.outputTokens)
    }))
    .filter((candidate) =>
      request.maxEstimatedCostMicros === undefined ||
      candidate.estimatedCostMicros <= request.maxEstimatedCostMicros
    )
    .sort((a, b) =>
      b.model.qualityScore - a.model.qualityScore ||
      a.estimatedCostMicros - b.estimatedCostMicros ||
      a.model.provider.localeCompare(b.model.provider) ||
      a.model.id.localeCompare(b.model.id)
    );

  const selected = candidates[0];
  if (!selected) throw new Error("NO_MODEL_SATISFIES_TASK_POLICY");
  return selected;
}
