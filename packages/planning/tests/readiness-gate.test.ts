import { describe, expect, it } from "vitest";
import { evaluateReadinessGate, type ReadinessCheck } from "../src/index.js";

describe("KDI project readiness gate", () => {
  it("allows ready status only when all checks have evidence or a reasoned N/A", () => {
    const checks: ReadinessCheck[] = [
      { id: "scope", title: "Approved scope", severity: "CRITICAL", status: "PASS", verifiedBy: "HUMAN", evidenceRef: "decision-1" },
      { id: "privacy", title: "Privacy review", severity: "CONDITIONAL", status: "NOT_APPLICABLE", rationale: "No personal data is processed." }
    ];
    expect(evaluateReadinessGate(checks).status).toBe("READY");
  });

  it("blocks on missing critical checks and AI-only critical evidence", () => {
    const checks: ReadinessCheck[] = [
      { id: "scope", title: "Approved scope", severity: "CRITICAL", status: "OPEN" },
      { id: "security", title: "Security review", severity: "CRITICAL", status: "PASS", verifiedBy: "AI", evidenceRef: "ai-summary" }
    ];
    const result = evaluateReadinessGate(checks);
    expect(result.status).toBe("BLOCKED");
    expect(result.blockerReasons).toContain("CRITICAL_CHECK_OPEN:scope");
    expect(result.blockerReasons).toContain("CRITICAL_EVIDENCE_REQUIRES_NON_AI_VERIFICATION:security");
    const missingVerifier = evaluateReadinessGate([
      { id: "scope", title: "Approved scope", severity: "CRITICAL", status: "PASS", evidenceRef: "approval-record" }
    ]);
    expect(missingVerifier.status).toBe("BLOCKED");
    expect(missingVerifier.blockerReasons).toContain("CRITICAL_EVIDENCE_REQUIRES_NON_AI_VERIFICATION:scope");
  });

  it("permits independent work with unresolved conditional checks", () => {
    const result = evaluateReadinessGate([
      { id: "scope", title: "Scope approval", severity: "CRITICAL", status: "PASS", verifiedBy: "HUMAN", evidenceRef: "decision-1" },
      { id: "analytics", title: "Analytics provider", severity: "CONDITIONAL", status: "OPEN" }
    ]);
    expect(result.status).toBe("READY_WITH_CONDITIONS");
    expect(result.conditions).toEqual(["CONDITION_OPEN:analytics"]);
  });

  it("rejects duplicate IDs, missing evidence and unexplained N/A", () => {
    const result = evaluateReadinessGate([
      { id: "x", title: "One", severity: "CRITICAL", status: "PASS" },
      { id: "x", title: "Duplicate", severity: "INFORMATIONAL", status: "NOT_APPLICABLE" }
    ]);
    expect(result.status).toBe("BLOCKED");
    expect(result.errors.length).toBeGreaterThan(0);
  });
});
