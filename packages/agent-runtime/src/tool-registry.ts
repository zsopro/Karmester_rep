import { createHash } from "node:crypto";

export interface ToolInputValidator {
  parse(input: unknown): { success: true; data: unknown } | { success: false };
}

export interface ToolExecutionContext {
  tenantId: string;
  projectId: string;
  workflowRunId: string;
  taskId: string;
  agentRunId: string;
  workerId: string;
  signal?: AbortSignal;
}

export interface ToolExecutionPolicy {
  allowedTools: ReadonlySet<string>;
  allowedPermissionScopes: ReadonlySet<string>;
  allowSideEffects: boolean;
}

export interface ToolDefinition {
  name: string;
  description: string;
  permissionScope: string;
  sideEffect: boolean;
  inputValidator: ToolInputValidator;
  timeoutMs: number;
  maxOutputBytes: number;
  execute(input: unknown, context: ToolExecutionContext, signal: AbortSignal): Promise<unknown>;
}

export interface ToolExecutionRecord {
  toolName: string;
  permissionScope: string;
  inputHash: string;
  outputHash?: string;
  status: "completed" | "failed";
  errorCode?: string;
  durationMs: number;
}

export interface ToolAuditSink {
  record(record: ToolExecutionRecord, context: ToolExecutionContext): Promise<void>;
}

export class ToolExecutionError extends Error {
  constructor(
    public readonly code:
      | "TOOL_NOT_FOUND"
      | "TOOL_NOT_ALLOWED"
      | "TOOL_PERMISSION_DENIED"
      | "TOOL_SIDE_EFFECT_DENIED"
      | "TOOL_INPUT_INVALID"
      | "TOOL_TIMEOUT"
      | "TOOL_CANCELLED"
      | "TOOL_OUTPUT_TOO_LARGE"
      | "TOOL_EXECUTION_FAILED"
  ) {
    super(code);
    this.name = "ToolExecutionError";
  }
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function safeJson(value: unknown): string {
  try {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) throw new Error("not-json");
    return serialized;
  } catch {
    throw new ToolExecutionError("TOOL_EXECUTION_FAILED");
  }
}

/**
 * Explicit tool allowlist with schema validation, scope checks, side-effect
 * policy, timeout, output cap and hash-only audit records.
 */
export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();

  constructor(private readonly auditSink?: ToolAuditSink) {}

  register(tool: ToolDefinition): void {
    if (!/^[a-z][a-z0-9_.-]{1,99}$/.test(tool.name)) throw new Error("INVALID_TOOL_NAME");
    if (this.tools.has(tool.name)) throw new Error("TOOL_ALREADY_REGISTERED");
    if (!tool.permissionScope.trim()) throw new Error("TOOL_PERMISSION_SCOPE_REQUIRED");
    if (tool.timeoutMs < 1 || tool.timeoutMs > 300_000) throw new Error("INVALID_TOOL_TIMEOUT");
    if (tool.maxOutputBytes < 1 || tool.maxOutputBytes > 10 * 1024 * 1024) {
      throw new Error("INVALID_TOOL_OUTPUT_LIMIT");
    }
    this.tools.set(tool.name, tool);
  }

  list(): Array<Pick<ToolDefinition, "name" | "description" | "permissionScope" | "sideEffect">> {
    return [...this.tools.values()]
      .map(({ name, description, permissionScope, sideEffect }) => ({
        name, description, permissionScope, sideEffect
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async execute(
    name: string,
    input: unknown,
    context: ToolExecutionContext,
    policy: ToolExecutionPolicy
  ): Promise<unknown> {
    const tool = this.tools.get(name);
    if (!tool) throw new ToolExecutionError("TOOL_NOT_FOUND");
    if (!policy.allowedTools.has(name)) throw new ToolExecutionError("TOOL_NOT_ALLOWED");
    if (!policy.allowedPermissionScopes.has(tool.permissionScope)) {
      throw new ToolExecutionError("TOOL_PERMISSION_DENIED");
    }
    if (tool.sideEffect && !policy.allowSideEffects) {
      throw new ToolExecutionError("TOOL_SIDE_EFFECT_DENIED");
    }

    const parsed = tool.inputValidator.parse(input);
    if (!parsed.success) throw new ToolExecutionError("TOOL_INPUT_INVALID");

    const inputJson = safeJson(parsed.data);
    const inputHash = sha256(inputJson);
    const startedAt = Date.now();
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const onParentAbort = () => controller.abort();
    if (context.signal?.aborted) throw new ToolExecutionError("TOOL_CANCELLED");
    context.signal?.addEventListener("abort", onParentAbort, { once: true });

    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          reject(new ToolExecutionError("TOOL_TIMEOUT"));
          controller.abort();
        }, tool.timeoutMs);
      });

      const cancellationPromise = new Promise<never>((_, reject) => {
        context.signal?.addEventListener("abort", () => {
          controller.abort();
          reject(new ToolExecutionError("TOOL_CANCELLED"));
        }, { once: true });
      });
      const executionPromise = Promise.resolve().then(() =>
        tool.execute(parsed.data, context, controller.signal)
      );
      const output = await Promise.race([executionPromise, timeoutPromise, cancellationPromise]);
      const outputJson = safeJson(output);
      if (Buffer.byteLength(outputJson, "utf8") > tool.maxOutputBytes) {
        throw new ToolExecutionError("TOOL_OUTPUT_TOO_LARGE");
      }

      await this.auditSink?.record({
        toolName: name,
        permissionScope: tool.permissionScope,
        inputHash,
        outputHash: sha256(outputJson),
        status: "completed",
        durationMs: Date.now() - startedAt
      }, context);
      return output;
    } catch (error) {
      const code = error instanceof ToolExecutionError ? error.code : "TOOL_EXECUTION_FAILED";
      await this.auditSink?.record({
        toolName: name,
        permissionScope: tool.permissionScope,
        inputHash,
        status: "failed",
        errorCode: code,
        durationMs: Date.now() - startedAt
      }, context);
      if (error instanceof ToolExecutionError) throw error;
      throw new ToolExecutionError("TOOL_EXECUTION_FAILED");
    } finally {
      if (timeout) clearTimeout(timeout);
      context.signal?.removeEventListener("abort", onParentAbort);
    }
  }
}
