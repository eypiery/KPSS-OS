import { db } from "@/db/client";
import { aiCoachUsage } from "@/db/schema/ai-coach";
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
 * AI-COACH-BACKEND-A — AI Kullanım ve Operasyonel Metrik Kaydedici.
 * Güvenlik: Asla API anahtarı, yetkilendirme başlığı veya hassas veri kaydetmez.
 */
export async function recordAiCoachUsage(
  input: RecordUsageInput,
): Promise<AiCoachUsageRecord | null> {
  try {
    const [row] = await db
      .insert(aiCoachUsage)
      .values({
        userId: input.userId,
        threadId: input.threadId ?? null,
        provider: input.provider,
        model: input.model,
        latencyMs: Math.max(0, input.latencyMs),
        status: input.status,
        inputTokens: input.inputTokens ?? null,
        outputTokens: input.outputTokens ?? null,
        totalTokens: input.totalTokens ?? null,
        errorMessage: input.errorMessage ? input.errorMessage.slice(0, 500) : null,
      })
      .returning();

    if (!row) return null;

    return {
      id: row.id,
      userId: row.userId,
      threadId: row.threadId,
      provider: row.provider,
      model: row.model,
      requestedAt: row.requestedAt,
      latencyMs: row.latencyMs,
      status: row.status as AiCoachUsageStatus,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      totalTokens: row.totalTokens,
      errorMessage: row.errorMessage,
    };
  } catch (err) {
    // Operasyonel günlükleme hatası ana kullanıcı akışını bloke etmemelidir
    console.error("Failed to record AI coach usage:", err instanceof Error ? err.message : err);
    return null;
  }
}
