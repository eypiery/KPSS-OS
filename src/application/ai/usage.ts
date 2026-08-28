import { aiServiceClient } from "@/lib/api-edge/ai-client";
import type { AiCoachUsageRecord, AiCoachUsageStatus } from "./types";

export type RecordUsageInput = {
  userId: string;
  threadId?: string | null;
  provider: string;
  model: string;
  latencyMs: number;
  status: AiCoachUsageStatus;
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  errorMessage?: string | null;
};

/**
 * AI-PERSISTENCE-COORDINATED-CUTOVER-A — AI API Service-backed Usage Recorder.
 * Persists token usage and model latency logs in dedicated AI DB.
 * Zero Core DB persistence.
 */
export async function recordAiCoachUsage(
  input: RecordUsageInput,
): Promise<AiCoachUsageRecord | null> {
  try {
    const row = await aiServiceClient.systemRecordUsage({
      userId: input.userId,
      threadId: input.threadId ?? undefined,
      provider: input.provider,
      model: input.model,
      latencyMs: Math.max(0, input.latencyMs),
      status: input.status,
      inputTokens: input.inputTokens ?? undefined,
      outputTokens: input.outputTokens ?? undefined,
      totalTokens: input.totalTokens ?? undefined,
      errorMessage: input.errorMessage ? input.errorMessage.slice(0, 500) : undefined,
    });

    if (!row) return null;

    return {
      id: row.id,
      userId: row.userId,
      threadId: row.threadId ?? null,
      provider: row.provider,
      model: row.model,
      requestedAt: new Date(row.requestedAt),
      latencyMs: row.latencyMs,
      status: row.status as AiCoachUsageStatus,
      inputTokens: row.inputTokens ?? null,
      outputTokens: row.outputTokens ?? null,
      totalTokens: row.totalTokens ?? null,
      errorMessage: row.errorMessage ?? null,
    };
  } catch (err) {
    // Operational telemetry failures must not block primary user response
    console.error("Failed to record AI coach usage:", err instanceof Error ? err.message : err);
    return null;
  }
}
