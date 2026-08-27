/**
 * @fileoverview Server-to-server (internal) authentication primitive.
 *
 * Internal routes are trusted callers (cron, orchestration) that legitimately
 * pass an explicit userId. They authenticate with a shared secret via the
 * `x-service-auth` header (or `Authorization: Bearer <secret>`), compared in
 * constant time. Fail-closed: a route guarded by this MUST reject when the
 * secret is unset or wrong. Never expose the secret to a browser bundle.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { createForbiddenError } from "@kpss/contracts";
import type { RequestContext } from "./http-server.js";

export function safeCompareSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export function extractServiceSecret(ctx: RequestContext): string | undefined {
  const header = ctx.req.headers["x-service-auth"];
  if (typeof header === "string" && header.trim().length > 0) {
    return header.trim();
  }
  const auth = ctx.req.headers.authorization;
  if (typeof auth === "string" && /^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, "").trim();
  }
  return undefined;
}

/**
 * Fail-closed internal-service guard. Throws 403 when the configured secret is
 * missing/empty or the request does not present the matching secret.
 */
export function requireServiceAuth(ctx: RequestContext, expectedSecret: string | undefined): void {
  if (!expectedSecret || expectedSecret.trim().length === 0) {
    throw createForbiddenError("Internal endpoint is not configured for service authentication.", ctx.requestId);
  }
  const provided = extractServiceSecret(ctx);
  if (!provided || !safeCompareSecret(provided, expectedSecret)) {
    throw createForbiddenError("Invalid service authentication credential.", ctx.requestId);
  }
}

/**
 * True when the request presents a valid service secret. Use for routes that
 * accept EITHER a user JWT OR an internal caller (with an explicit userId).
 */
export function hasValidServiceAuth(ctx: RequestContext, expectedSecret: string | undefined): boolean {
  if (!expectedSecret || expectedSecret.trim().length === 0) return false;
  const provided = extractServiceSecret(ctx);
  return !!provided && safeCompareSecret(provided, expectedSecret);
}
