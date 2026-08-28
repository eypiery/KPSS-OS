import { aiServiceClient } from "@/lib/api-edge/ai-client";
import { AI_RATE_LIMIT_PER_HOUR, AI_RATE_LIMIT_PER_MINUTE } from "./config";
import { AiRateLimitedError } from "./errors";

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds?: number;
};

/**
 * AI-PERSISTENCE-COORDINATED-CUTOVER-A — AI API Service-backed Rate Limiter.
 * Atomically checks and consumes rate limit windows on AI DB.
 * Zero Core DB persistence.
 */
export async function checkAndConsumeAiRateLimit(
  userId: string,
): Promise<RateLimitResult> {
  const result = await aiServiceClient.systemConsumeRateLimit({
    userId,
    maxPerMinute: AI_RATE_LIMIT_PER_MINUTE,
    maxPerHour: AI_RATE_LIMIT_PER_HOUR,
  });

  if (!result) {
    // When AI API is completely unreachable, allow request to fail gracefully downstream
    return { allowed: true };
  }

  return {
    allowed: result.allowed,
    retryAfterSeconds: result.retryAfterSeconds,
  };
}

/**
 * Hız sınırını doğrular, aşılmışsa doğrudan `AiRateLimitedError` fırlatır.
 */
export async function assertAiRateLimit(userId: string): Promise<void> {
  const result = await checkAndConsumeAiRateLimit(userId);
  if (!result.allowed) {
    throw new AiRateLimitedError();
  }
}
