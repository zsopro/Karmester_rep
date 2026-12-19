import { describe, expect, it } from "vitest";
import {
  assertSkillExecutionAllowed,
  buildContextPacket,
  estimateModelCostMicros,
  ProviderRegistry,
  redactSecrets,
  selectModel,
  SkillRegistry,
  type ModelDescriptor,
  type ModelProviderAdapter
} from "../src/index.js";

const models: ModelDescriptor[] = [
  {
    id: "fast-small",
    provider: "local",
    contextWindowTokens: 8_000,
    maxOutputTokens: 2_000,
    inputCostMicrosPerMillion: 0,
    outputCostMicrosPerMillion: 0,
    qualityScore: 60,
    capabilities: ["text"],
    supportsTools: false,
    supportsStructuredOutput: true,
    enabled: true
  },
  {
    id: "reasoning-large",
    provider: "cloud-a",
    contextWindowTokens: 128_000,
    maxOutputTokens: 8_000,
    inputCostMicrosPerMillion: 2_000_000,
    outputCostMicrosPerMillion: 8_000_000,
    qualityScore: 95,
    capabilities: ["text", "reasoning", "tools"],
    supportsTools: true,
    supportsStructuredOutput: true,
    enabled: true
  }
];

describe("model registry and routing", () => {
  it("selects the highest-quality model inside all capability and cost constraints", () => {
    const selected = selectModel(models, {
      inputTokens: 10_000,
      outputTokens: 2_000,
      requiredCapabilities: ["reasoning"],
      requireTools: true,
      maxEstimatedCostMicros: 30_000_000
    });
    expect(selected.model.id).toBe("reasoning-large");
    expect(selected.estimatedCostMicros).toBe(36_000_000);
  });

  it("rejects a request when no model satisfies the budget", () => {
    expect(() => selectModel(models, {
      inputTokens: 10_000,
      outputTokens: 2_000,
      requiredCapabilities: ["reasoning"],
      maxEstimatedCostMicros: 1
    })).toThrow("NO_MODEL_SATISFIES_TASK_POLICY");
  });

  it("calculates cost in micro-USD deterministically", () => {
    expect(estimateModelCostMicros(models[1]!, 1_000_000, 1_000_000)).toBe(10_000_000);
  });

  it("rejects duplicate provider registrations", () => {
    const adapter: ModelProviderAdapter = {
      providerId: "test-provider",
      listModels: async () => [],
      generate: async () => ({
        output: "ok",
        inputTokens: 1,
        outputTokens: 1,
        finishReason: "completed"
      })
    };
    const registry = new ProviderRegistry();
    registry.register(adapter);
    expect(() => registry.register(adapter)).toThrow("PROVIDER_ALREADY_REGISTERED");
  });
});

describe("context packing and secret redaction", () => {
  it("redacts common bearer and API token patterns", () => {
    const result = redactSecrets("Authorization: Bearer abc.def.token and sk-123456789012345678901234");
    expect(result.redactionCount).toBe(2);
    expect(result.text).not.toContain("abc.def.token");
    expect(result.text).not.toContain("sk-123456789012345678901234");
  });

  it("never drops required specification/task context and excludes low-priority history", () => {
    const packet = buildContextPacket([
      { id: "spec", kind: "master_specification", text: "Approved product requirements.", priority: 10 },
      { id: "task", kind: "task", text: "Implement the next workflow task.", priority: 10 },
      { id: "history", kind: "history", text: "Old conversation history ".repeat(100), priority: 1 }
    ], { maxTokens: 30 });

    expect(packet.segments.map((segment) => segment.id)).toEqual(["spec", "task"]);
    expect(packet.excludedSegmentIds).toEqual(["history"]);
  });

  it("fails closed if mandatory governance context exceeds the budget", () => {
    expect(() => buildContextPacket([
      { id: "spec", kind: "master_specification", text: "x".repeat(200), priority: 1 },
      { id: "task", kind: "task", text: "y".repeat(200), priority: 1 }
    ], { maxTokens: 10 })).toThrow("REQUIRED_CONTEXT_EXCEEDS_BUDGET");
  });
});

describe("versioned skill registry", () => {
  const manifest = {
    id: "typescript-review",
    version: "1.0.0",
    name: "TypeScript Review",
    description: "Reviews TypeScript changes and reports findings.",
    contentHash: "a".repeat(64),
    requiredCapabilities: ["text", "code-review"],
    allowedTools: ["repository.read"],
    permissionScopes: ["repository:read"],
    sideEffects: false,
    deterministic: true
  };

  it("registers immutable versions and enforces exact tool and permission grants", () => {
    const registry = new SkillRegistry();
    registry.register(manifest);
    expect(registry.resolve("typescript-review", "1.0.0").contentHash).toBe("a".repeat(64));
    expect(() => registry.register(manifest)).toThrow("SKILL_VERSION_ALREADY_REGISTERED");

    expect(() => assertSkillExecutionAllowed(manifest, {
      allowedTools: new Set(["repository.read"]),
      allowedPermissionScopes: new Set(["repository:read"]),
      allowSideEffects: false
    })).not.toThrow();

    expect(() => assertSkillExecutionAllowed(manifest, {
      allowedTools: new Set(),
      allowedPermissionScopes: new Set(["repository:read"]),
      allowSideEffects: false
    })).toThrow("SKILL_TOOL_NOT_ALLOWED");
  });

  it("rejects wildcard permissions", () => {
    const registry = new SkillRegistry();
    expect(() => registry.register({
      ...manifest,
      id: "unsafe-skill",
      permissionScopes: ["*"]
    })).toThrow("WILDCARD_SKILL_PERMISSION_FORBIDDEN");
  });
});
