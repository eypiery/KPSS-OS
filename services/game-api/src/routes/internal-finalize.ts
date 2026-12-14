/**
 * @fileoverview W11-G — directed `game-core.finalize-session` v1 command route (service path).
 *
 *   POST /v1/internal/game/sessions/:id/finalize
 *
 * Registered ONLY when `GAME_FINALIZE_COMMAND_ENABLED=1` (off by default: the route is absent, 404). Guarded by the
 * Stage-1 caller registry read from `GAME_SERVICE_AUTH_CALLERS_JSON` (`config.ts`); with no registry every caller is
 * refused (403). There is no legacy shared-secret path for this route. No real caller exists until Go (Wave 12).
 */

import {
  createServiceAuthPolicy,
  requireServiceAuth,
  type HttpServer,
  type RequestContext,
} from "@kpss/service-core";
import type { GameApiConfig } from "../config.js";
import type { GameDomainService } from "../domain/game-service.js";
import { parseFinalizeCommand, type FinalizeGameSessionResponse } from "../domain/finalize.js";

export const INTERNAL_FINALIZE_ROUTE = "/v1/internal/game/sessions/:id/finalize" as const;

export function registerInternalFinalizeRoutes(
  server: HttpServer,
  config: GameApiConfig,
  gameService: GameDomainService
): void {
  if (!config.finalizeCommandEnabled) return;

  // Built once at registration: a malformed registry fails startup (fail closed), it is never parsed per request.
  const finalizeServiceAuthPolicy = createServiceAuthPolicy({
    registryJson: config.serviceAuthCallersJson,
    legacySecret: undefined,
    configName: "GAME_SERVICE_AUTH_CALLERS_JSON",
  });

  server.post(INTERNAL_FINALIZE_ROUTE, async (ctx: RequestContext): Promise<FinalizeGameSessionResponse> => {
    const principal = requireServiceAuth(ctx, finalizeServiceAuthPolicy);
    const pathSessionId = ctx.params?.id ?? "";
    const request = parseFinalizeCommand(ctx.body, pathSessionId, ctx.requestId);
    return gameService.finalizeSessionCommand(
      request,
      ctx.requestId,
      {
        correlationId: ctx.lineage?.correlationId,
        causationId: ctx.lineage?.causationId,
      },
      principal.callerId
    );
  });
}
