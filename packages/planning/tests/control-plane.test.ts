import { describe, expect, it } from "vitest";
import { CommandRegistry } from "../src/command-registry.js";
import { assignAgent } from "../src/agent-assignment.js";
import { evaluateSupervision } from "../src/supervision.js";
import { validateTraceability } from "../src/traceability.js";
import { sanitizeTranscript, validateVoiceSession } from "../src/voice.js";
import { buildDashboardSnapshot } from "../src/dashboard.js";

describe("command registry", () => {
  it("enforces permissions, project context and destructive confirmation", () => {
    const registry = new CommandRegistry();
    registry.register({ id: "workflow.cancel", title: "Cancel workflow", description: "Stops a workflow",
      aliases: ["stop workflow"], category: "workflow", risk: "DESTRUCTIVE",
      requiredPermissions: ["workflow:manage"], requiresProject: true });
    expect(registry.resolve("stop workflow", { permissions: ["workflow:manage"], projectId: "p" })?.allowed).toBe(false);
    expect(registry.resolve("workflow.cancel", { permissions: ["workflow:manage"], projectId: "p" }, true)?.allowed).toBe(true);
    expect(registry.resolve("workflow.cancel", { permissions: [] }, true)?.reasons).toContain("PROJECT_CONTEXT_REQUIRED");
  });
  it("rejects duplicate aliases", () => {
    const registry = new CommandRegistry();
    registry.register({ id: "project.open", title: "Open", description: "Open project", aliases: ["open"],
      category: "project", risk: "READ", requiredPermissions: [] });
    expect(() => registry.register({ id: "project.close", title: "Close", description: "Close project", aliases: ["OPEN"],
      category: "project", risk: "WRITE", requiredPermissions: [] })).toThrow("COMMAND_ALIAS_CONFLICT");
  });
});
describe("dynamic agent assignment", () => {
  it("selects the least-loaded eligible agent deterministically", () => {
    const result = assignAgent({ capabilities: ["typescript"] }, [
      { id: "a", capabilities: ["typescript"], enabled: true, activeTasks: 2, maxParallelTasks: 2 },
      { id: "b", capabilities: ["typescript", "testing"], enabled: true, activeTasks: 0, maxParallelTasks: 2 }
    ]);
    expect(result.selectedAgentId).toBe("b");
  });
  it("does not exceed agent capacity or relax capability requirements", () => {
    expect(assignAgent({ capabilities: ["security"] }, [
      { id: "a", capabilities: ["security"], enabled: true, activeTasks: 1, maxParallelTasks: 1 }
    ]).selectedAgentId).toBeNull();
  });
});
describe("continuous supervision", () => {
  it("raises stable findings for stale workers, open gates and pending approvals", () => {
    const result = evaluateSupervision({
      projectId: "p", capturedAt: "2026-01-01T00:10:00.000Z",
      tasks: [{ id: "t", status: "running", updatedAt: "2026-01-01T00:00:00.000Z" }],
      agents: [{ id: "a", status: "running", heartbeatAt: "2026-01-01T00:00:00.000Z" }],
      openCriticalGateIds: ["g"], pendingApprovalIds: ["approval"]
    }, { staleTaskMs: 60_000, staleAgentMs: 60_000, overdueGraceMs: 0 });
    expect(result.map((item) => item.code)).toContain("AGENT_HEARTBEAT_STALE");
    expect(result.map((item) => item.key)).toContain("gate-open:g");
    expect(result[0]?.severity).toBe("CRITICAL");
  });
});
describe("traceability", () => {
  it("requires requirement-to-test and change-to-evidence links", () => {
    const result = validateTraceability({ nodes: [
      { id: "r", kind: "requirement", label: "R" }, { id: "t", kind: "test", label: "T" },
      { id: "c", kind: "change", label: "C" }, { id: "e", kind: "evidence", label: "E" }
    ], edges: [{ fromId: "r", toId: "t", relation: "verified-by" }, { fromId: "c", toId: "e", relation: "proven-by" }] });
    expect(result.valid).toBe(true);
    expect(result.orphanNodeIds).toEqual([]);
  });
  it("reports missing evidence and broken endpoints", () => {
    const result = validateTraceability({ nodes: [{ id: "r", kind: "requirement", label: "R" }],
      edges: [{ fromId: "r", toId: "missing", relation: "tested-by" }] });
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toContain("TRACE_EDGE_ENDPOINT_MISSING");
    expect(result.requirementsWithoutTests).toEqual(["r"]);
  });
});
describe("voice privacy and locale handling", () => {
  it("requires consent, supported locale and disabled audio persistence", () => {
    expect(validateVoiceSession("hu-HU", ["hu-HU"], {
      userConsent: true, persistAudio: false, maxTranscriptCharacters: 5000
    }).allowed).toBe(true);
    expect(validateVoiceSession("hu-HU", ["en-US"], {
      userConsent: false, persistAudio: true, maxTranscriptCharacters: 5000
    }).allowed).toBe(false);
  });
  it("strips control characters and enforces transcript bounds", () => {
    expect(sanitizeTranscript("  Hell\u0000ó  ", 20)).toBe("Helló");
    expect(() => sanitizeTranscript("long text", 2)).toThrow("VOICE_TRANSCRIPT_TOO_LONG");
  });
});
describe("dashboard projection", () => {
  it("builds stable three-level summary counts and rejects unknown task links", () => {
    const snapshot = buildDashboardSnapshot({ projectId: "p", capturedAt: "2026-01-01T00:00:00Z",
      functions: [{ id: "f", title: "API", taskIds: ["t1", "t2"] }],
      tasks: [{ id: "t1", status: "running" }, { id: "t2", status: "blocked" }],
      agents: [{ id: "a", status: "waiting" }] });
    expect(snapshot.totals.runningTasks).toBe(1);
    expect(snapshot.functions[0]?.taskCounts.blocked).toBe(1);
    expect(snapshot.totals.waitingAgents).toBe(1);
    expect(() => buildDashboardSnapshot({ projectId: "p", capturedAt: "2026-01-01",
      functions: [{ id: "f", title: "API", taskIds: ["missing"] }], tasks: [], agents: [] })).toThrow();
  });
});
