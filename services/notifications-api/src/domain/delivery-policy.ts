/**
 * @fileoverview W11-N — bounded retry policy and secret-safe error text for notification deliveries.
 *
 * COPIED (D-W11-10, not extracted; extraction is `W11-OWN-8`) from the §M9.4 work-queue pattern in
 * `services/progress-api/src/work/work-queue.ts` (`clampMaxAttempts`, `clampRetryPolicy`, `computeRetryDelayMs`,
 * `clampWorkBatch`, `clampLeaseMs`) and `work/sanitize.ts` (`sanitizeWorkError`). Deterministic (no jitter), finite,
 * never NaN / negative / infinite (§J9, §J31).
 */

export const DELIVERY_BATCH = { DEFAULT: 10, MIN: 1, MAX: 100 } as const;
export const DELIVERY_LEASE = { DEFAULT_MS: 30_000, MIN_MS: 1_000, MAX_MS: 600_000 } as const;
export const DELIVERY_MAX_ATTEMPTS = { DEFAULT: 5, MIN: 1, MAX: 100 } as const;

export interface RetryPolicy {
  /** First backoff delay (after attempt 1). */
  baseMs: number;
  /** Hard ceiling on any single backoff delay. */
  maxMs: number;
  /** Geometric factor. */
  factor: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = { baseMs: 1_000, maxMs: 300_000, factor: 2 };

export const RETRY_POLICY_BOUNDS = {
  baseMs: { min: 1, max: 3_600_000 },
  maxMs: { min: 1, max: 86_400_000 },
  factor: { min: 1, max: 60 },
} as const;

function clampFinite(v: number | undefined, dflt: number, min: number, max: number): number {
  if (v === undefined || !Number.isFinite(v)) return dflt;
  return Math.min(max, Math.max(min, v));
}

export function clampBatchSize(n: number | undefined): number {
  if (n === undefined || !Number.isFinite(n) || n < 1) return DELIVERY_BATCH.DEFAULT;
  return Math.min(DELIVERY_BATCH.MAX, Math.max(DELIVERY_BATCH.MIN, Math.trunc(n)));
}

export function clampLeaseMs(ms: number | undefined): number {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return DELIVERY_LEASE.DEFAULT_MS;
  return Math.min(DELIVERY_LEASE.MAX_MS, Math.max(DELIVERY_LEASE.MIN_MS, Math.trunc(ms)));
}

/** Finite, clamped attempt budget. An unbounded value must never produce an immortal delivery. */
export function clampMaxAttempts(n: number | undefined): number {
  if (n === undefined || !Number.isFinite(n)) return DELIVERY_MAX_ATTEMPTS.DEFAULT;
  return Math.min(DELIVERY_MAX_ATTEMPTS.MAX, Math.max(DELIVERY_MAX_ATTEMPTS.MIN, Math.trunc(n)));
}

export function clampRetryPolicy(policy?: Partial<RetryPolicy>): RetryPolicy {
  const maxMs = clampFinite(policy?.maxMs, DEFAULT_RETRY_POLICY.maxMs, RETRY_POLICY_BOUNDS.maxMs.min, RETRY_POLICY_BOUNDS.maxMs.max);
  const baseMs = Math.min(
    maxMs,
    clampFinite(policy?.baseMs, DEFAULT_RETRY_POLICY.baseMs, RETRY_POLICY_BOUNDS.baseMs.min, RETRY_POLICY_BOUNDS.baseMs.max)
  );
  const factor = clampFinite(policy?.factor, DEFAULT_RETRY_POLICY.factor, RETRY_POLICY_BOUNDS.factor.min, RETRY_POLICY_BOUNDS.factor.max);
  return { baseMs, maxMs, factor };
}

/** Exponential backoff with cap for the retry after `attemptCount` failed attempts (1-based: 1 → `baseMs`). */
export function computeRetryDelayMs(attemptCount: number, policy: Partial<RetryPolicy> = DEFAULT_RETRY_POLICY): number {
  const p = clampRetryPolicy(policy);
  const a = Math.max(1, Math.trunc(Number.isFinite(attemptCount) ? attemptCount : 1));
  const raw = p.baseMs * Math.pow(p.factor, a - 1);
  return Math.min(p.maxMs, Math.max(0, Math.round(raw)));
}

/** Matches the `notification_deliveries.last_error` CHECK. */
export const MAX_DELIVERY_ERROR_LENGTH = 1000;

const REDACTIONS: readonly [RegExp, string][] = [
  [/\bpostgres(?:ql)?:\/\/[^\s'"]+/gi, "[redacted-db-url]"],
  [/\bbearer\s+[A-Za-z0-9._~+/-]+=*/gi, "[redacted-token]"],
  [/\bauthorization\s*[:=]\s*\S+/gi, "authorization=[redacted]"],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[redacted-jwt]"],
  [/\b(?:password|passwd|pwd|secret|api[_-]?key)\s*[:=]\s*\S+/gi, "credential=[redacted]"],
];

/** Collapse whitespace, strip known secret shapes, hard-truncate. Never a stack, never the payload. Never throws. */
export function sanitizeDeliveryError(raw: unknown): string {
  let text: string;
  if (raw instanceof Error) {
    text = raw.message || raw.name || "Error";
  } else if (typeof raw === "string") {
    text = raw;
  } else {
    try {
      text = JSON.stringify(raw) ?? String(raw);
    } catch {
      text = "unstringifiable error";
    }
  }
  text = text.replace(/\s+/g, " ").trim();
  for (const [re, repl] of REDACTIONS) text = text.replace(re, repl);
  if (text.length > MAX_DELIVERY_ERROR_LENGTH) text = `${text.slice(0, MAX_DELIVERY_ERROR_LENGTH - 1)}…`;
  return text.length > 0 ? text : "unknown error";
}
