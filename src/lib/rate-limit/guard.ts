import "server-only";
import { createHash } from "node:crypto";
import type postgres from "postgres";
import { getPolicy } from "./policies";
import { consumeRateLimit } from "./rate-limiter";
import { RateLimitedError, isRateLimitedError } from "./errors";
import { toSafeError } from "@/application/safe-error";
import type { RateLimitResult, WritePolicyName } from "./types";

export interface RateLimitGuardOptions {
  client?: postgres.Sql;
  now?: Date;
}

/**
 * Asserts that an authenticated user has not exceeded their quota for the given policy.
 * Throws `RateLimitedError` if quota is exhausted.
 */
export async function assertWriteRateLimit(
  userId: string,
  policyName: WritePolicyName,
  options?: RateLimitGuardOptions
): Promise<RateLimitResult> {
  const policy = getPolicy(policyName);
  const key = `user:${userId}:${policyName}`;
  const result = await consumeRateLimit(key, policy, options);

  if (!result.allowed) {
    throw new RateLimitedError(result.retryAfterSeconds);
  }

  return result;
}

/**
 * Non-throwing rate limit check for authenticated users.
 */
export async function checkWriteRateLimit(
  userId: string,
  policyName: WritePolicyName,
  options?: RateLimitGuardOptions
): Promise<RateLimitResult> {
  const policy = getPolicy(policyName);
  const key = `user:${userId}:${policyName}`;
  return consumeRateLimit(key, policy, options);
}

/**
 * Asserts rate limit for anonymous writes by hashing server-derived identifier (e.g. email or IP).
 * Never stores raw sensitive email/IP in rate limit key.
 * Throws `RateLimitedError` if quota is exhausted.
 */
export async function assertAnonymousWriteRateLimit(
  identifier: string,
  policyName: WritePolicyName,
  options?: RateLimitGuardOptions
): Promise<RateLimitResult> {
  const policy = getPolicy(policyName);
  const hash = createHash("sha256")
    .update(identifier.trim().toLowerCase())
    .digest("hex")
    .slice(0, 32);
  const key = `anon:${hash}:${policyName}`;
  const result = await consumeRateLimit(key, policy, options);

  if (!result.allowed) {
    throw new RateLimitedError(result.retryAfterSeconds);
  }

  return result;
}

/**
 * Non-throwing rate limit check for anonymous requests.
 */
export async function checkAnonymousWriteRateLimit(
  identifier: string,
  policyName: WritePolicyName,
  options?: RateLimitGuardOptions
): Promise<RateLimitResult> {
  const policy = getPolicy(policyName);
  const hash = createHash("sha256")
    .update(identifier.trim().toLowerCase())
    .digest("hex")
    .slice(0, 32);
  const key = `anon:${hash}:${policyName}`;
  return consumeRateLimit(key, policy, options);
}

/**
 * Centralized error handler for Server Actions:
 * Returns structured rate limit error or falls back to safe domain error.
 */
export function toActionResultError(
  err: unknown,
  fallback: string,
  context: string
): { ok: false; error: string; code?: "RATE_LIMITED" } {
  if (isRateLimitedError(err)) {
    return { ok: false, error: err.message, code: "RATE_LIMITED" };
  }

  return {
    ok: false,
    error: toSafeError(err, fallback, context),
  };
}
