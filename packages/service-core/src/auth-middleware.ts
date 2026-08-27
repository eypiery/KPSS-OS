/**
 * @fileoverview Authentication middleware and user resolution primitive for service endpoints.
 * Enforces fail-closed token verification and derives identity exclusively from verified 'sub'.
 */

import {
  extractBearerToken,
  createUnauthorizedError,
  type TokenVerifier,
  type AuthUserClaims,
} from "@kpss/contracts";
import type { Middleware, RequestContext } from "./http-server.js";

export interface AuthenticatedUserContext {
  userId: string;
  claims: AuthUserClaims;
}

/**
 * Creates an HTTP middleware that extracts and cryptographically verifies the Bearer JWT.
 * Attaches verified claims to `ctx.user`.
 */
export function createAuthMiddleware(
  verifier: TokenVerifier,
  options?: { optional?: boolean }
): Middleware {
  return async (ctx: RequestContext, next: () => Promise<void>) => {
    const authHeader = ctx.req.headers.authorization;
    const token = extractBearerToken(authHeader);

    if (!token) {
      if (options?.optional) {
        ctx.user = null;
        return next();
      }
      throw createUnauthorizedError(
        "Missing or malformed Authorization header. Expected Bearer token.",
        ctx.requestId
      );
    }

    const verification = await verifier.verifyToken(token);

    if (!verification.valid || !verification.claims) {
      if (options?.optional) {
        ctx.user = null;
        return next();
      }
      throw createUnauthorizedError(
        verification.error ?? "Invalid or expired authentication token",
        ctx.requestId
      );
    }

    ctx.user = verification.claims;
    return next();
  };
}

/**
 * Reusable user identity resolution primitive for route handlers.
 * Extracts userId exclusively from verified 'sub' claim.
 * Throws 401 Unauthorized if request context lacks verified authentication.
 */
export function requireAuthenticatedUser(ctx: RequestContext): AuthenticatedUserContext {
  if (!ctx.user || !ctx.user.sub || typeof ctx.user.sub !== "string" || ctx.user.sub.trim().length === 0) {
    throw createUnauthorizedError(
      "User authentication required for this operation",
      ctx.requestId
    );
  }

  return {
    userId: ctx.user.sub,
    claims: ctx.user,
  };
}
