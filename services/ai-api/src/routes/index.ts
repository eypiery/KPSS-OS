/**
 * @fileoverview Main router registration for AI API service.
 *
 * W10-A2: `/v1/chat` runs on the re-hosted `ChatService`; the coach route (`POST /v1/internal/ai/coach/ask`) is mounted
 * ONLY when a coach service is handed in (i.e. `AI_COACH_ORCHESTRATION_ENABLED` is on, see `app.ts`). It shares the
 * Stage-1 caller registry policy of the internal persistence routes (`AI_SERVICE_AUTH_CALLERS_JSON`).
 */

import { HealthCheckManager, createServiceAuthPolicy, type HttpServer } from "@kpss/service-core";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerChatRoutes } from "./chat.js";
import { registerThreadRoutes } from "./threads.js";
import { registerInternalAiRoutes } from "./internal-ai.js";
import { registerInternalCoachRoute } from "./internal-coach.js";
import type { AiApiConfig } from "../config.js";
import type { ChatService } from "../orchestration/chat-service.js";
import type { CoachService } from "../orchestration/coach-service.js";
import type { IAiPersistenceRepository } from "../domain/types.js";

export function registerRoutes(
  server: HttpServer,
  config: AiApiConfig,
  startTime: number,
  healthManager: HealthCheckManager,
  aiService: ChatService,
  repo?: IAiPersistenceRepository,
  coachService?: CoachService,
): void {
  registerHealthRoutes(server, healthManager, config.serviceName, startTime);
  registerMetaRoutes(server, config, startTime);
  registerChatRoutes(server, aiService);

  if (repo) {
    const serviceAuthPolicy = createServiceAuthPolicy({
      registryJson: config.serviceAuthCallersJson,
      legacySecret: config.serviceSecret,
      configName: "AI_SERVICE_AUTH_CALLERS_JSON",
    });
    registerThreadRoutes(server, repo);
    registerInternalAiRoutes(server, repo, serviceAuthPolicy);
    if (coachService) {
      registerInternalCoachRoute(server, coachService, serviceAuthPolicy);
    }
  }
}
