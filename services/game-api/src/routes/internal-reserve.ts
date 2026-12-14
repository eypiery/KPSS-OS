/**
 * @fileoverview W12-G — directed `game-core.reserve-realtime-session` v1 command route (service path).
 *
 *   POST /v1/internal/game/realtime-sessions
 *
 * Registered ONLY when `GAME_RESERVE_COMMAND_ENABLED=1` (off by default: route is absent, 404).
 * Security:
 *   1. Stage-1 service authentication (`GAME_SERVICE_AUTH_CALLERS_JSON`), caller MUST be `"realtime-game"` (403 otherwise).
 *   2. Forwarded user Bearer token in `Authorization` verified via game-api's token verifier; `userId` comes
 *      exclusively from verified `sub` (401 on missing/invalid bearer, body `userId` rejected with 400).
 *   3. Status: 201 on first reservation, 200 on idempotent replay, 409 `RESERVE_CONFLICT` on parameter mismatch.
 */

import { createForbiddenError } from "@kpss/contracts";
import {
  createServiceAuthPolicy,
  requireAuthenticatedUser,
  requireServiceAuth,
  type HttpServer,
  type RequestContext,
} from "@kpss/service-core";
import type { GameCoreReserveRealtimeSessionRequest, GameCoreReserveRealtimeSessionResponse } from "../../../../packages/contracts/src/game-reserve-realtime-session.js";
import type { GameApiConfig } from "../config.js";
import {
  REALTIME_GAME_CALLER_ID,
  parseReserveCommand,
  type ReserveRealtimeSessionOutcome,
} from "../domain/reserve.js";

export const INTERNAL_RESERVE_ROUTE = "/v1/internal/game/realtime-sessions" as const;

export interface ReserveCommandService {
  reserveRealtimeSession(
    userId: string,
    request: GameCoreReserveRealtimeSessionRequest,
    requestId?: string
  ): Promise<ReserveRealtimeSessionOutcome>;
}

export function registerInternalReserveRoutes(
  server: HttpServer,
  config: GameApiConfig,
  reserveService: ReserveCommandService
): void {
  const enabled = (config as GameApiConfig & { reserveCommandEnabled?: boolean }).reserveCommandEnabled === true;
  if (!enabled) return;

  // Fail closed at startup on malformed GAME_SERVICE_AUTH_CALLERS_JSON.
  const reserveServiceAuthPolicy = createServiceAuthPolicy({
    registryJson: config.serviceAuthCallersJson,
    legacySecret: undefined,
    configName: "GAME_SERVICE_AUTH_CALLERS_JSON",
  });

  server.post(
    INTERNAL_RESERVE_ROUTE,
    async (ctx: RequestContext): Promise<GameCoreReserveRealtimeSessionResponse> => {
      const principal = requireServiceAuth(ctx, reserveServiceAuthPolicy);
      if (principal.callerId !== REALTIME_GAME_CALLER_ID) {
        throw createForbiddenError(
          "Only realtime-game caller may reserve realtime game sessions.",
          ctx.requestId
        );
      }

      const { userId } = requireAuthenticatedUser(ctx);
      const request = parseReserveCommand(ctx.body, ctx.requestId);
      const outcome = await reserveService.reserveRealtimeSession(userId, request, ctx.requestId);

      ctx.res.statusCode = outcome.created ? 201 : 200;
      return outcome.response;
    }
  );
}
