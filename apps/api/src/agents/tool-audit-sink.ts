import { toolExecutions, type DatabaseRuntime } from "@karmester/database";
import type {
  ToolAuditSink,
  ToolExecutionContext,
  ToolExecutionRecord
} from "@karmester/agent-runtime";

/**
 * Persists only hashes and bounded metadata. Tool inputs/outputs and secrets
 * are intentionally never copied into the audit table.
 */
export class DatabaseToolAuditSink implements ToolAuditSink {
  constructor(private readonly database: DatabaseRuntime) {}

  async record(record: ToolExecutionRecord, context: ToolExecutionContext): Promise<void> {
    const errorCode = record.errorCode && /^[A-Z0-9_]{2,120}$/.test(record.errorCode)
      ? record.errorCode
      : undefined;

    await this.database.withTenantScope(context.tenantId, async (db) => {
      await db.insert(toolExecutions).values({
        tenantId: context.tenantId,
        projectId: context.projectId,
        agentRunId: context.agentRunId,
        taskId: context.taskId,
        toolName: record.toolName,
        permissionScope: record.permissionScope,
        inputHash: record.inputHash,
        outputHash: record.outputHash,
        status: record.status,
        errorCode,
        durationMs: Math.max(0, Math.min(300_000, Math.floor(record.durationMs)))
      });
    });
  }
}
