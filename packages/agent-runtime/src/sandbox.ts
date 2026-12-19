import { assertSafeRepositoryPath } from "@karmester/repository";

export interface SandboxFile {
  path: string;
  contentBase64: string;
}

export interface SandboxRequest {
  imageDigest: string;
  command: readonly string[];
  files: readonly SandboxFile[];
  timeoutMs: number;
  memoryMb: number;
  networkPolicy: "none" | "allowlist";
}

export interface SandboxResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  truncated: boolean;
}

export interface SandboxTransport {
  /** Must execute remotely in a disposable, isolated container or microVM. */
  executeIsolated(request: SandboxRequest): Promise<SandboxResult>;
}

/**
 * Validates an execution request before delegating to an isolated worker.
 * This package never executes user code in the API/agent process.
 */
function truncateUtf8(value: string, maximumBytes: number): string {
  const buffer = Buffer.from(value, "utf8");
  return buffer.byteLength <= maximumBytes ? value : buffer.subarray(0, maximumBytes).toString("utf8");
}

export class SandboxRunner {
  constructor(
    private readonly transport: SandboxTransport,
    private readonly allowedImageDigests: ReadonlySet<string>,
    private readonly maxTimeoutMs = 120_000,
    private readonly maxMemoryMb = 2_048,
    private readonly maxOutputBytes = 1_048_576
  ) {}

  async run(request: SandboxRequest): Promise<SandboxResult> {
    if (!/^.+@sha256:[a-f0-9]{64}$/.test(request.imageDigest)) {
      throw new Error("SANDBOX_IMAGE_MUST_BE_DIGEST_PINNED");
    }
    if (!this.allowedImageDigests.has(request.imageDigest)) {
      throw new Error("SANDBOX_IMAGE_NOT_ALLOWED");
    }
    if (request.command.length === 0 || request.command.some((part) => !part || part.includes("\u0000"))) {
      throw new Error("INVALID_SANDBOX_COMMAND");
    }
    if (
      request.command[0] === "sh" ||
      request.command[0] === "bash" ||
      request.command[0] === "cmd" ||
      request.command[0] === "powershell"
    ) {
      throw new Error("SHELL_ENTRYPOINT_FORBIDDEN");
    }
    if (request.timeoutMs < 1 || request.timeoutMs > this.maxTimeoutMs) {
      throw new Error("SANDBOX_TIMEOUT_LIMIT_EXCEEDED");
    }
    if (request.memoryMb < 64 || request.memoryMb > this.maxMemoryMb) {
      throw new Error("SANDBOX_MEMORY_LIMIT_EXCEEDED");
    }
    if (request.networkPolicy !== "none") {
      throw new Error("SANDBOX_NETWORK_ACCESS_NOT_ENABLED");
    }

    if (request.files.length > 100) throw new Error("SANDBOX_FILE_COUNT_LIMIT_EXCEEDED");
    let totalFileBytes = 0;
    for (const file of request.files) {
      assertSafeRepositoryPath(file.path);
      if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(file.contentBase64)) {
        throw new Error("INVALID_SANDBOX_FILE_ENCODING");
      }
      const fileBytes = Buffer.from(file.contentBase64, "base64").byteLength;
      if (fileBytes > 2 * 1024 * 1024) throw new Error("SANDBOX_FILE_TOO_LARGE");
      totalFileBytes += fileBytes;
      if (totalFileBytes > 10 * 1024 * 1024) throw new Error("SANDBOX_TOTAL_FILE_LIMIT_EXCEEDED");
    }

    const result = await this.transport.executeIsolated({ ...request, networkPolicy: "none" });
    const outputLimit = Math.floor(this.maxOutputBytes / 2);
    const stdout = truncateUtf8(result.stdout, outputLimit);
    const stderr = truncateUtf8(result.stderr, outputLimit);
    return {
      ...result,
      stdout,
      stderr,
      truncated: result.truncated || stdout !== result.stdout || stderr !== result.stderr
    };
  }
}
