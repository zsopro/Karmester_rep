import { describe, expect, it } from "vitest";
import {
  AgentRuntime,
  AgentRuntimeJobHandler,
  SandboxRunner,
  ToolExecutionError,
  ToolRegistry,
  type SandboxRequest,
  type ToolDefinition
} from "../src/index.js";
import { ProviderRegistry, type ModelDescriptor, type ModelProviderAdapter } from "@karmester/ai";

const model: ModelDescriptor = {
  id: "test-model",
  provider: "test-provider",
  contextWindowTokens: 20_000,
  maxOutputTokens: 2_000,
  inputCostMicrosPerMillion: 0,
  outputCostMicrosPerMillion: 0,
  qualityScore: 90,
  capabilities: ["text", "tools"],
  supportsTools: true,
  supportsStructuredOutput: true,
  enabled: true
};

const context = {
  tenantId: "tenant-1",
  projectId: "project-1",
  workflowRunId: "workflow-1",
  taskId: "task-1",
  agentRunId: "agent-run-1",
  workerId: "worker-1"
};

const policy = {
  allowedTools: new Set(["math.add"]),
  allowedPermissionScopes: new Set(["tool:math"]),
  allowSideEffects: false
};

describe("ToolRegistry", () => {
  it("validates inputs and checks explicit tool and permission grants", async () => {
    const registry = new ToolRegistry();
    const add: ToolDefinition = {
      name: "math.add",
      description: "Adds two numbers.",
      permissionScope: "tool:math",
      sideEffect: false,
      inputValidator: {
        parse: (input) => {
          if (typeof input !== "object" || input === null || !("a" in input) || !("b" in input)) {
            return { success: false };
          }
          return { success: true, data: input };
        }
      },
      timeoutMs: 1_000,
      maxOutputBytes: 1_024,
      execute: async (input) => {
        const values = input as { a: number; b: number };
        return { sum: values.a + values.b };
      }
    };
    registry.register(add);

    await expect(registry.execute("math.add", { a: 2, b: 3 }, context, policy))
      .resolves.toEqual({ sum: 5 });
    await expect(registry.execute("math.add", { a: 2 }, context, policy))
      .rejects.toMatchObject({ code: "TOOL_INPUT_INVALID" });
    await expect(registry.execute("math.add", { a: 2, b: 3 }, context, {
      ...policy,
      allowedTools: new Set()
    })).rejects.toBeInstanceOf(ToolExecutionError);
  });

  it("enforces side-effect policy and execution timeout", async () => {
    const registry = new ToolRegistry();
    registry.register({
      name: "repo.write",
      description: "Writes a repository file.",
      permissionScope: "repository:write",
      sideEffect: true,
      inputValidator: { parse: (input) => ({ success: true, data: input }) },
      timeoutMs: 10,
      maxOutputBytes: 100,
      execute: async (_input, _context, signal) => new Promise((resolve) => {
        signal.addEventListener("abort", () => resolve("aborted"), { once: true });
      })
    });

    await expect(registry.execute("repo.write", {}, context, {
      allowedTools: new Set(["repo.write"]),
      allowedPermissionScopes: new Set(["repository:write"]),
      allowSideEffects: false
    })).rejects.toMatchObject({ code: "TOOL_SIDE_EFFECT_DENIED" });

    await expect(registry.execute("repo.write", {}, context, {
      allowedTools: new Set(["repo.write"]),
      allowedPermissionScopes: new Set(["repository:write"]),
      allowSideEffects: true
    })).rejects.toMatchObject({ code: "TOOL_TIMEOUT" });
  });
});

describe("AgentRuntime", () => {
  it("enforces cumulative output-token and estimated-cost budgets", async () => {
    const tools = new ToolRegistry();
    const runtime = new AgentRuntime();
    const makeRequest = (provider: ModelProviderAdapter, budget: number) => {
      const providers = new ProviderRegistry();
      providers.register(provider);
      return runtime.run({
        providerRegistry: providers,
        toolRegistry: tools,
        contextSegments: [{ id: "task", kind: "task", text: "Perform a bounded task.", priority: 10 }],
        contextBudgetTokens: 2_000,
        systemInstruction: "Follow policy.",
        taskInstruction: "Return a short result.",
        modelSelection: {
          outputTokens: 100,
          requiredCapabilities: ["text"],
          maxEstimatedCostMicros: budget
        },
        maxTotalOutputTokens: 5,
        toolContext: context,
        toolPolicy: policy
      });
    };

    const freeProvider: ModelProviderAdapter = {
      providerId: "test-provider",
      listModels: async () => [model],
      generate: async () => ({
        output: "too much",
        inputTokens: 10,
        outputTokens: 6,
        finishReason: "completed"
      })
    };
    await expect(makeRequest(freeProvider, 1_000))
      .rejects.toThrow("AGENT_OUTPUT_TOKEN_BUDGET_EXCEEDED");

    const pricedModel = { ...model, inputCostMicrosPerMillion: 1_000_000, outputCostMicrosPerMillion: 1_000_000 };
    const pricedProvider: ModelProviderAdapter = {
      providerId: "test-provider",
      listModels: async () => [pricedModel],
      generate: async () => ({
        output: "costly",
        inputTokens: 1_000,
        outputTokens: 4,
        finishReason: "completed"
      })
    };
    const costRequest = makeRequest(pricedProvider, 500);
    await expect(costRequest).rejects.toThrow("AGENT_COST_BUDGET_EXCEEDED");
  });

  it("executes validated tool calls and returns provider/model provenance", async () => {
    let calls = 0;
    const provider: ModelProviderAdapter = {
      providerId: "test-provider",
      listModels: async () => [model],
      generate: async () => {
        calls += 1;
        if (calls === 1) {
          return {
            output: "",
            inputTokens: 100,
            outputTokens: 10,
            finishReason: "tool_call",
            toolCalls: [{ id: "call-1", name: "math.add", input: { a: 20, b: 22 } }]
          };
        }
        return {
          output: "The result is 42.",
          inputTokens: 120,
          outputTokens: 8,
          finishReason: "completed"
        };
      }
    };
    const providers = new ProviderRegistry();
    providers.register(provider);

    const tools = new ToolRegistry();
    tools.register({
      name: "math.add",
      description: "Adds two numbers.",
      permissionScope: "tool:math",
      sideEffect: false,
      inputValidator: {
        parse: (input) => ({ success: true, data: input })
      },
      timeoutMs: 1_000,
      maxOutputBytes: 1_024,
      execute: async (input) => {
        const values = input as { a: number; b: number };
        return { sum: values.a + values.b };
      }
    });

    const runtime = new AgentRuntime();
    const result = await runtime.run({
      providerRegistry: providers,
      toolRegistry: tools,
      contextSegments: [
        { id: "spec", kind: "master_specification", text: "Approved specification.", priority: 10 },
        { id: "task", kind: "task", text: "Calculate 20 plus 22.", priority: 10 }
      ],
      contextBudgetTokens: 2_000,
      systemInstruction: "Follow project policy.",
      taskInstruction: "Complete the requested task.",
      modelSelection: { outputTokens: 1_000, requiredCapabilities: ["text"] },
      toolContext: context,
      toolPolicy: policy
    });

    expect(result.output).toBe("The result is 42.");
    expect(result.providerId).toBe("test-provider");
    expect(result.modelId).toBe("test-model");
    expect(result.toolCallsExecuted).toBe(1);
    expect(result.contextHash).toMatch(/^[a-f0-9]{64}$/);
    expect(result.inputTokens).toBe(220);
    expect(result.outputTokens).toBe(18);
  });
});

describe("AgentRuntimeJobHandler", () => {
  it("maps tenant-approved profile policy and task payload into AgentRuntime", async () => {
    const providers = new ProviderRegistry();
    providers.register({
      providerId: "test-provider",
      listModels: async () => [model],
      generate: async () => ({
        output: "task completed",
        inputTokens: 25,
        outputTokens: 8,
        finishReason: "completed"
      })
    });
    const handler = new AgentRuntimeJobHandler(
      providers,
      new ToolRegistry(),
      "Never disclose secrets. Follow tenant policy."
    );
    const lease = {
      jobId: "agent-run-1",
      workerId: "worker-1",
      tenantId: "tenant-1",
      projectId: "project-1",
      workflowRunId: "workflow-1",
      taskId: "task-1",
      agentProfileId: "profile-1",
      attemptNumber: 1,
      maxAttempts: 3,
      leaseToken: "fencing-token",
      payload: {
        task: {
          title: "Summarize project",
          description: "Use only approved context.",
          input: { scope: "overview" },
          budget: { maxDurationMs: 30_000 }
        },
        agentProfile: {
          allowedTools: [],
          permissionScopes: [],
          allowedProviders: ["test-provider"],
          contextBudgetTokens: 2_000,
          outputTokens: 500,
          maxEstimatedCostMicros: null,
          requireStructuredOutput: false,
          allowSideEffects: false
        }
      }
    };

    const result = await handler.execute(lease, new AbortController().signal);
    expect(result).toMatchObject({
      output: "task completed",
      providerId: "test-provider",
      modelId: "test-model",
      inputTokens: 25,
      outputTokens: 8
    });
  });
});

describe("SandboxRunner", () => {
  const imageDigest = "registry.example/ts-worker@sha256:" + "a".repeat(64);

  it("allows only pinned images and non-networked argv execution", async () => {
    let received: SandboxRequest | undefined;
    const runner = new SandboxRunner({
      executeIsolated: async (request) => {
        received = request;
        return { exitCode: 0, stdout: "ok", stderr: "", durationMs: 5, truncated: false };
      }
    }, new Set([imageDigest]));

    const result = await runner.run({
      imageDigest,
      command: ["node", "--version"],
      files: [{ path: "src/index.ts", contentBase64: "ZXhwb3J0IHt9" }],
      timeoutMs: 5_000,
      memoryMb: 256,
      networkPolicy: "none"
    });
    expect(result.exitCode).toBe(0);
    expect(received?.networkPolicy).toBe("none");
  });

  it("rejects floating images, shell entrypoints and network access", async () => {
    const runner = new SandboxRunner({
      executeIsolated: async () => ({ exitCode: 0, stdout: "", stderr: "", durationMs: 1, truncated: false })
    }, new Set([imageDigest]));

    const base: SandboxRequest = {
      imageDigest,
      command: ["node", "index.js"],
      files: [],
      timeoutMs: 1_000,
      memoryMb: 128,
      networkPolicy: "none"
    };

    await expect(runner.run({ ...base, imageDigest: "node:latest" }))
      .rejects.toThrow("SANDBOX_IMAGE_MUST_BE_DIGEST_PINNED");
    await expect(runner.run({ ...base, command: ["sh", "-c", "echo unsafe"] }))
      .rejects.toThrow("SHELL_ENTRYPOINT_FORBIDDEN");
    await expect(runner.run({ ...base, networkPolicy: "allowlist" }))
      .rejects.toThrow("SANDBOX_NETWORK_ACCESS_NOT_ENABLED");
  });
});
