export interface AgentCandidate {
  id: string;
  capabilities: readonly string[];
  enabled: boolean;
  activeTasks: number;
  maxParallelTasks: number;
  priority?: number;
}
export interface AgentTaskRequirements {
  capabilities: readonly string[];
  preferredAgentIds?: readonly string[];
}
export interface AgentAssignment {
  selectedAgentId: string | null;
  rankedAgentIds: string[];
  reasons: string[];
}
export function assignAgent(
  requirements: AgentTaskRequirements,
  candidates: readonly AgentCandidate[]
): AgentAssignment {
  if (new Set(requirements.capabilities).size !== requirements.capabilities.length ||
    requirements.capabilities.some((value) => !value.trim())) {
    throw new Error("INVALID_AGENT_CAPABILITY_REQUIREMENTS");
  }
  const eligible = candidates.filter((candidate) =>
    candidate.enabled &&
    candidate.id.trim().length > 0 &&
    Number.isSafeInteger(candidate.activeTasks) && candidate.activeTasks >= 0 &&
    Number.isSafeInteger(candidate.maxParallelTasks) && candidate.maxParallelTasks > 0 &&
    candidate.activeTasks < candidate.maxParallelTasks &&
    requirements.capabilities.every((capability) => candidate.capabilities.includes(capability))
  );
  const preferred = new Set(requirements.preferredAgentIds ?? []);
  eligible.sort((a, b) =>
    Number(preferred.has(b.id)) - Number(preferred.has(a.id)) ||
    (a.activeTasks / a.maxParallelTasks) - (b.activeTasks / b.maxParallelTasks) ||
    (b.priority ?? 0) - (a.priority ?? 0) ||
    a.id.localeCompare(b.id)
  );
  const selected = eligible[0];
  return {
    selectedAgentId: selected?.id ?? null,
    rankedAgentIds: eligible.map((candidate) => candidate.id),
    reasons: selected
      ? ["CAPABILITIES_MATCHED", "CAPACITY_AVAILABLE", ...(preferred.has(selected.id) ? ["PREFERENCE_MATCHED"] : [])]
      : ["NO_ENABLED_AGENT_WITH_REQUIRED_CAPABILITIES_AND_CAPACITY"]
  };
}
