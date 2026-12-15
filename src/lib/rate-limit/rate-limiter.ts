import "server-only";
import type postgres from "postgres";
import { pgClient } from "@/db/pg-client";
import type { RateLimitPolicy, RateLimitResult } from "./types";

/**
 * Server-side atomic write rate limiter backed by Core PostgreSQL.
 * Uses atomic INSERT ... ON CONFLICT DO UPDATE RETURNING request_count
 * to guarantee concurrency safety and race-freedom across multiple server instances.
 */
export async function consumeRateLimit(
  key: string,
  policy: RateLimitPolicy,
  options?: { client?: postgres.Sql; now?: Date }
): Promise<RateLimitResult> {
  const sql = options?.client ?? pgClient;
  const now = options?.now ?? new Date();
  const nowMs = now.getTime();
  const windowMs = policy.windowSeconds * 1000;
  const windowStartMs = Math.floor(nowMs / windowMs) * windowMs;
  const windowStart = new Date(windowStartMs);
  const windowStartIso = windowStart.toISOString();
  const nowIso = now.toISOString();

  try {
    const rows = await sql<{ count: number }[]>`
      INSERT INTO write_rate_limits (limiter_key, window_start, request_count, updated_at)
      VALUES (${key}, ${windowStartIso}::timestamptz, 1, ${nowIso}::timestamptz)
      ON CONFLICT (limiter_key, window_start)
      DO UPDATE SET
        request_count = write_rate_limits.request_count + 1,
        updated_at = ${nowIso}::timestamptz
      RETURNING request_count as "count"
    `;

    const count = Number(rows[0]?.count ?? 1);
    const allowed = count <= policy.maxRequests;
    const retryAfterSeconds = allowed
      ? undefined
      : Math.max(1, Math.ceil((windowStartMs + windowMs - nowMs) / 1000));

    return {
      allowed,
      limit: policy.maxRequests,
      remaining: Math.max(0, policy.maxRequests - count),
      retryAfterSeconds,
      currentCount: count,
      windowSeconds: policy.windowSeconds,
    };
  } catch (err) {
    console.error("[rate-limiter] storage check failed:", err);
    // Security failure mode: Fail-closed for write operations unless explicitly configured otherwise
    if (policy.failClosed !== false) {
      return {
        allowed: false,
        limit: policy.maxRequests,
        remaining: 0,
        retryAfterSeconds: 60,
        currentCount: policy.maxRequests + 1,
        windowSeconds: policy.windowSeconds,
      };
    }
    return {
      allowed: true,
      limit: policy.maxRequests,
      remaining: 1,
      retryAfterSeconds: undefined,
      currentCount: 1,
      windowSeconds: policy.windowSeconds,
    };
  }
}
