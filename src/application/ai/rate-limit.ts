import { sql } from "drizzle-orm";
import { withRlsDb } from "@/db/rls-client";
import { AI_RATE_LIMIT_PER_HOUR, AI_RATE_LIMIT_PER_MINUTE } from "./config";
import { AiRateLimitedError } from "./errors";

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds?: number;
};

/**
 * AI-COACH-BACKEND-A — PostgreSQL Tabanlı Dayanıklı Hız Sınırlayıcı (Rate Limiter).
 * Kullanıcı başına dakika ve saat pencerelerini atomik olarak denetler ve artırır.
 */
export async function checkAndConsumeAiRateLimit(
  userId: string,
): Promise<RateLimitResult> {
  return withRlsDb(userId, async (tx) => {
    // 1. Dakikalık pencere (son 60 saniye / geçerli dakika)
    const minuteRows = await tx.execute<{ count: number }>(sql`
      insert into ai_coach_rate_limits (user_id, window_type, window_start, request_count, updated_at)
      values (
        ${userId},
        'minute',
        date_trunc('minute', now()),
        1,
        now()
      )
      on conflict (user_id, window_type, window_start)
      do update set
        request_count = ai_coach_rate_limits.request_count + 1,
        updated_at = now()
      returning request_count as "count"
    `);

    const minuteCount = minuteRows[0]?.count ?? 1;
    if (minuteCount > AI_RATE_LIMIT_PER_MINUTE) {
      return { allowed: false, retryAfterSeconds: 60 };
    }

    // 2. Saatlik pencere (son 1 saat / geçerli saat)
    const hourRows = await tx.execute<{ count: number }>(sql`
      insert into ai_coach_rate_limits (user_id, window_type, window_start, request_count, updated_at)
      values (
        ${userId},
        'hour',
        date_trunc('hour', now()),
        1,
        now()
      )
      on conflict (user_id, window_type, window_start)
      do update set
        request_count = ai_coach_rate_limits.request_count + 1,
        updated_at = now()
      returning request_count as "count"
    `);

    const hourCount = hourRows[0]?.count ?? 1;
    if (hourCount > AI_RATE_LIMIT_PER_HOUR) {
      return { allowed: false, retryAfterSeconds: 3600 };
    }

    return { allowed: true };
  });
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
