/**
 * Deterministic project/stage readiness gate.
 *
 * The gate evaluates evidence and policy; it does not infer user approval.
 * AI-generated evidence may inform a check but cannot satisfy a critical gate.
 */

export type GateSeverity = "CRITICAL" | "CONDITIONAL" | "INFORMATIONAL";
export type GateCheckStatus = "PASS" | "OPEN" | "NOT_APPLICABLE";
export type GateVerifier = "SYSTEM" | "HUMAN" | "AI";

export interface ReadinessCheck {
  id: string;
  title: string;
  severity: GateSeverity;
  status: GateCheckStatus;
  verifiedBy?: GateVerifier;
  evidenceRef?: string;
  rationale?: string;
}

export interface ReadinessGateResult {
  status: "READY" | "READY_WITH_CONDITIONS" | "BLOCKED";
  passedCheckIds: string[];
  openCheckIds: string[];
  blockerReasons: string[];
  conditions: string[];
  errors: string[];
}

export function evaluateReadinessGate(
  checks: readonly ReadinessCheck[]
): ReadinessGateResult {
  const errors: string[] = [];
  const seen = new Set<string>();
  const passedCheckIds: string[] = [];
  const openCheckIds: string[] = [];
  const blockerReasons: string[] = [];
  const conditions: string[] = [];

  for (const check of checks) {
    if (!check.id.trim()) errors.push("Readiness check ID is required.");
    if (seen.has(check.id)) errors.push(`Duplicate readiness check ID: ${check.id}`);
    seen.add(check.id);

    if (!check.title.trim()) errors.push(`Readiness check ${check.id} needs a title.`);
    if (check.status === "NOT_APPLICABLE" && !check.rationale?.trim()) {
      errors.push(`Readiness check ${check.id} needs a rationale when marked not applicable.`);
    }
    if (check.status === "PASS" && !check.evidenceRef?.trim()) {
      errors.push(`Readiness check ${check.id} needs an evidence reference to pass.`);
    }

    if (check.status === "PASS") {
      if (check.severity === "CRITICAL" && check.verifiedBy !== "HUMAN" && check.verifiedBy !== "SYSTEM") {
        openCheckIds.push(check.id);
        blockerReasons.push(`CRITICAL_EVIDENCE_REQUIRES_NON_AI_VERIFICATION:${check.id}`);
      } else {
        passedCheckIds.push(check.id);
      }
      continue;
    }

    if (check.status === "NOT_APPLICABLE") {
      passedCheckIds.push(check.id);
      continue;
    }

    openCheckIds.push(check.id);
    if (check.severity === "CRITICAL") blockerReasons.push(`CRITICAL_CHECK_OPEN:${check.id}`);
    else if (check.severity === "CONDITIONAL") conditions.push(`CONDITION_OPEN:${check.id}`);
  }

  const status = errors.length > 0 || blockerReasons.length > 0
    ? "BLOCKED"
    : conditions.length > 0
      ? "READY_WITH_CONDITIONS"
      : "READY";

  return {
    status,
    passedCheckIds: passedCheckIds.sort(),
    openCheckIds: openCheckIds.sort(),
    blockerReasons: blockerReasons.sort(),
    conditions: conditions.sort(),
    errors
  };
}
