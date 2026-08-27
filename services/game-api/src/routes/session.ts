/**
 * @fileoverview Infrastructure session proof endpoint.
 * GET /v1/auth/session
 * Proves that incoming request is authenticated without exposing sensitive user or service details.
 */

import { requireAuthenticatedUser, type RequestContext } from "@kpss/service-core";

export function registerSessionRoutes(
  router: { get: (path: string, handler: (ctx: RequestContext) => unknown) => void }
): void {
  router.get("/v1/auth/session", (ctx) => {
    // Cryptographically verified user identity required
    requireAuthenticatedUser(ctx);

    // Minimal infrastructure proof response
    return {
      authenticated: true,
    };
  });
}
