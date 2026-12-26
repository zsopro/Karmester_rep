/**
 * Deterministic domain contracts for KDI discovery.
 *
 * Language-model extraction may propose these records, but this module is the
 * authority for validating provenance and preventing inferred approval.
 */

export type DiscoveryItemStatus =
  | "PROPOSED"
  | "OPEN_QUESTION"
  | "ASSUMPTION"
  | "APPROVED"
  | "REJECTED"
  | "DEFERRED"
  | "NOT_APPLICABLE"
  | "SUPERSEDED";

export type DiscoverySourceKind = "conversation" | "file" | "manual" | "repository" | "voice";

export interface DiscoverySource {
  kind: DiscoverySourceKind;
  sourceId: string;
  capturedAt: string;
  /** Optional exact location within the source (message, line, timestamp). */
  locator?: string;
}

export interface RequirementDraft {
  id: string;
  title: string;
  statement: string;
  status: DiscoveryItemStatus;
  source: DiscoverySource;
  confidence?: number;
  acceptanceCriteria: string[];
}

export interface QuestionOption {
  id: string;
  label: string;
  description?: string;
}

export interface DiscoveryQuestion {
  id: string;
  prompt: string;
  rationale: string;
  options: QuestionOption[];
  affectedTaskIds: string[];
  source: DiscoverySource;
  status: "OPEN" | "ANSWERED" | "CANCELLED";
  answerOptionId?: string;
  answeredBy?: string;
  answeredAt?: string;
}

export interface DiscoveryDecision {
  questionId: string;
  optionId: string;
  decidedBy: string;
  decidedAt: string;
  /** Decisions are user-authored, never inferred from an AI completion. */
  authority: "HUMAN";
}

export interface DiscoveryValidationResult {
  valid: boolean;
  errors: string[];
}

function nonEmpty(value: string): boolean {
  return value.trim().length > 0;
}

function isIsoDate(value: string): boolean {
  return Number.isFinite(Date.parse(value));
}

export function validateRequirementDraft(
  requirement: RequirementDraft
): DiscoveryValidationResult {
  const errors: string[] = [];
  if (!nonEmpty(requirement.id)) errors.push("Requirement ID is required.");
  if (!nonEmpty(requirement.title)) errors.push("Requirement title is required.");
  if (!nonEmpty(requirement.statement)) errors.push("Requirement statement is required.");
  if (!nonEmpty(requirement.source.sourceId)) errors.push("Source ID is required.");
  if (!isIsoDate(requirement.source.capturedAt)) errors.push("Source timestamp must be a valid date.");
  if (requirement.confidence !== undefined &&
      (!Number.isFinite(requirement.confidence) || requirement.confidence < 0 || requirement.confidence > 1)) {
    errors.push("Confidence must be between 0 and 1.");
  }
  if (requirement.status === "APPROVED") {
    errors.push("A draft cannot self-assert APPROVED; use an explicit human approval action.");
  }
  return { valid: errors.length === 0, errors };
}

export function validateDiscoveryQuestion(
  question: DiscoveryQuestion
): DiscoveryValidationResult {
  const errors: string[] = [];
  if (!nonEmpty(question.id)) errors.push("Question ID is required.");
  if (!nonEmpty(question.prompt)) errors.push("Question prompt is required.");
  if (!nonEmpty(question.rationale)) errors.push("Question rationale is required.");
  if (!nonEmpty(question.source.sourceId)) errors.push("Question source ID is required.");
  if (!isIsoDate(question.source.capturedAt)) errors.push("Question source timestamp must be a valid date.");

  const optionIds = new Set<string>();
  for (const option of question.options) {
    if (!nonEmpty(option.id) || !nonEmpty(option.label)) {
      errors.push("Every question option needs a non-empty ID and label.");
    }
    if (optionIds.has(option.id)) errors.push(`Duplicate question option ID: ${option.id}`);
    optionIds.add(option.id);
  }
  if (question.options.length > 0 && question.options.length < 2) {
    errors.push("A choice question must provide at least two options.");
  }
  if (new Set(question.affectedTaskIds).size !== question.affectedTaskIds.length) {
    errors.push("Affected task IDs must be unique.");
  }
  if (question.status === "ANSWERED") {
    if (!question.answerOptionId || !optionIds.has(question.answerOptionId)) {
      errors.push("An answered question must reference one of its declared options.");
    }
    if (!question.answeredBy || !question.answeredAt || !isIsoDate(question.answeredAt)) {
      errors.push("An answered question must include a human actor and a valid answer timestamp.");
    }
  } else if (question.answerOptionId || question.answeredBy || question.answeredAt) {
    errors.push("An unanswered question cannot contain answer metadata.");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Resolves a question only with an explicit human identity and a declared
 * option. AI-generated recommendations cannot call this as a user action.
 */
export function resolveDiscoveryQuestion(
  question: DiscoveryQuestion,
  optionId: string,
  decidedBy: string,
  decidedAt: string
): { question: DiscoveryQuestion; decision: DiscoveryDecision } {
  const validation = validateDiscoveryQuestion(question);
  if (!validation.valid) throw new Error(validation.errors.join(" "));
  if (question.status !== "OPEN") throw new Error("Only an open question can be answered.");
  if (!question.options.some((option) => option.id === optionId)) {
    throw new Error("The selected option does not belong to this question.");
  }
  if (!nonEmpty(decidedBy)) throw new Error("A human decision-maker is required.");
  if (!isIsoDate(decidedAt)) throw new Error("Decision timestamp must be a valid date.");

  const resolved: DiscoveryQuestion = {
    ...question,
    status: "ANSWERED",
    answerOptionId: optionId,
    answeredBy: decidedBy,
    answeredAt: decidedAt
  };
  return {
    question: resolved,
    decision: {
      questionId: question.id,
      optionId,
      decidedBy,
      decidedAt,
      authority: "HUMAN"
    }
  };
}

/** A decision is not implied by a proposal, confidence score, or AI output. */
export function canExecuteRequirement(status: DiscoveryItemStatus): boolean {
  return status === "APPROVED";
}
