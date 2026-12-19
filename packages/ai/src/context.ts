import { createHash } from "node:crypto";

export type ContextKind =
  | "security_policy"
  | "master_specification"
  | "execution_state"
  | "approval"
  | "task"
  | "source"
  | "conversation"
  | "tool_result"
  | "history";

export interface ContextSegment {
  id: string;
  kind: ContextKind;
  text: string;
  priority: number;
  sourceRef?: string;
  immutable?: boolean;
  required?: boolean;
}

export interface ContextBudget {
  maxTokens: number;
}

export interface ContextPacket {
  segments: Array<ContextSegment & { text: string; estimatedTokens: number }>;
  excludedSegmentIds: string[];
  estimatedTokens: number;
  redactionCount: number;
  contextHash: string;
}

const REQUIRED_KINDS = new Set<ContextKind>([
  "security_policy", "master_specification", "execution_state", "approval", "task"
]);

const CONTEXT_ORDER: ContextKind[] = [
  "security_policy", "master_specification", "execution_state", "approval",
  "task", "source", "conversation", "tool_result", "history"
];

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export interface RedactionResult {
  text: string;
  redactionCount: number;
}

/** Removes common API token and private-key patterns before model submission. */
export function redactSecrets(input: string): RedactionResult {
  let redactionCount = 0;
  const patterns = [
    /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi,
    /\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,})\b/g,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g
  ];

  let text = input;
  for (const pattern of patterns) {
    text = text.replace(pattern, () => {
      redactionCount += 1;
      return "[REDACTED_SECRET]";
    });
  }
  return { text, redactionCount };
}

/**
 * Packs context by priority without dropping mandatory governance material.
 * Optional history/tool output is excluded whole; required text is never
 * silently truncated. Token estimation is conservative and deterministic.
 */
export function buildContextPacket(
  input: readonly ContextSegment[],
  budget: ContextBudget
): ContextPacket {
  if (!Number.isSafeInteger(budget.maxTokens) || budget.maxTokens < 1) {
    throw new Error("INVALID_CONTEXT_BUDGET");
  }

  const ids = new Set<string>();
  const prepared = input.map((segment) => {
    if (!segment.id.trim() || ids.has(segment.id)) throw new Error("INVALID_CONTEXT_SEGMENT_ID");
    ids.add(segment.id);
    const redacted = redactSecrets(segment.text);
    return {
      ...segment,
      text: redacted.text,
      redactionCount: redacted.redactionCount,
      estimatedTokens: estimateTokens(redacted.text),
      required: segment.required === true || segment.immutable === true || REQUIRED_KINDS.has(segment.kind)
    };
  });

  const required = prepared.filter((segment) => segment.required);
  const optional = prepared.filter((segment) => !segment.required);
  const sortPriority = (a: typeof prepared[number], b: typeof prepared[number]) =>
    b.priority - a.priority || a.id.localeCompare(b.id);

  required.sort(sortPriority);
  optional.sort(sortPriority);

  const requiredTokens = required.reduce((sum, segment) => sum + segment.estimatedTokens, 0);
  if (requiredTokens > budget.maxTokens) {
    throw new Error("REQUIRED_CONTEXT_EXCEEDS_BUDGET");
  }

  const selected = [...required];
  let usedTokens = requiredTokens;
  const excludedSegmentIds: string[] = [];

  for (const segment of optional) {
    if (usedTokens + segment.estimatedTokens <= budget.maxTokens) {
      selected.push(segment);
      usedTokens += segment.estimatedTokens;
    } else {
      excludedSegmentIds.push(segment.id);
    }
  }

  selected.sort((a, b) =>
    CONTEXT_ORDER.indexOf(a.kind) - CONTEXT_ORDER.indexOf(b.kind) ||
    b.priority - a.priority ||
    a.id.localeCompare(b.id)
  );

  const packetSegments = selected.map(({ redactionCount: _redactions, required: _required, ...segment }) => segment);
  const redactionCount = selected.reduce((sum, segment) => sum + segment.redactionCount, 0);
  const contextHash = createHash("sha256")
    .update(packetSegments.map((segment) => `${segment.id}\0${segment.text}`).join("\n"))
    .digest("hex");

  return {
    segments: packetSegments,
    excludedSegmentIds: excludedSegmentIds.sort(),
    estimatedTokens: usedTokens,
    redactionCount,
    contextHash
  };
}
