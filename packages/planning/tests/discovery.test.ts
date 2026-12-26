import { describe, expect, it } from "vitest";
import {
  canExecuteRequirement,
  resolveDiscoveryQuestion,
  validateDiscoveryQuestion,
  validateRequirementDraft,
  type DiscoveryQuestion,
  type RequirementDraft
} from "../src/index.js";

const source = { kind: "conversation" as const, sourceId: "src-1", capturedAt: "2026-12-26T10:00:00.000Z" };

describe("KDI discovery contracts", () => {
  it("keeps extracted requirements proposed and rejects self-approved drafts", () => {
    const draft: RequirementDraft = {
      id: "REQ-1", title: "Optional sign-in", statement: "The site may support accounts.",
      status: "PROPOSED", source, confidence: 0.9, acceptanceCriteria: []
    };
    expect(validateRequirementDraft(draft).valid).toBe(true);
    expect(canExecuteRequirement(draft.status)).toBe(false);
    expect(validateRequirementDraft({ ...draft, status: "APPROVED" }).valid).toBe(false);
    expect(canExecuteRequirement("APPROVED")).toBe(true);
  });

  it("validates a question and records only an explicit human answer", () => {
    const question: DiscoveryQuestion = {
      id: "Q-1", prompt: "Is sign-in required?", rationale: "It changes the account and session architecture.",
      options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }],
      affectedTaskIds: ["auth", "account-ui"], source, status: "OPEN"
    };
    expect(validateDiscoveryQuestion(question).valid).toBe(true);
    const resolved = resolveDiscoveryQuestion(question, "no", "user-1", "2026-12-26T10:05:00.000Z");
    expect(resolved.question.status).toBe("ANSWERED");
    expect(resolved.decision.authority).toBe("HUMAN");
    expect(resolved.decision.optionId).toBe("no");
  });

  it("rejects undeclared options, duplicate options and AI-only answers", () => {
    const question: DiscoveryQuestion = {
      id: "Q-2", prompt: "Choose an option", rationale: "A choice is needed.",
      options: [{ id: "a", label: "A" }, { id: "a", label: "Duplicate" }],
      affectedTaskIds: [], source, status: "OPEN"
    };
    expect(validateDiscoveryQuestion(question).valid).toBe(false);
    const clean = { ...question, options: [{ id: "a", label: "A" }, { id: "b", label: "B" }] };
    expect(() => resolveDiscoveryQuestion(clean, "other", "user-1", "2026-12-26T10:05:00.000Z")).toThrow();
    expect(() => resolveDiscoveryQuestion(clean, "a", "", "2026-12-26T10:05:00.000Z")).toThrow();
  });
});
