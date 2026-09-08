/**
 * @fileoverview Main router registration for AI API service.
 */

import { HealthCheckManager, createServiceAuthPolicy, type HttpServer } from "@kpss/service-core";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerChatRoutes } from "./chat.js";
import { registerThreadRoutes } from "./threads.js";
import { registerInternalAiRoutes } from "./internal-ai.js";
import type { AiApiConfig } from "../config.js";
import type { StandaloneAiService } from "../domain/ai-service.js";
import type { IAiPersistenceRepository } from "../domain/types.js";

export function registerRoutes(
  server: HttpServer,
  config: AiApiConfig,
  startTime: number,
  healthManager: HealthCheckManager,
  aiService: StandaloneAiService,
  repo?: IAiPersistenceRepository
): void {
  registerHealthRoutes(server, healthManager, config.serviceName, startTime);
  registerMetaRoutes(server, config, startTime);
  registerChatRoutes(server, aiService);

  if (repo) {
    registerThreadRoutes(server, repo);
    registerInternalAiRoutes(
      server,
      repo,
      createServiceAuthPolicy({
        registryJson: config.serviceAuthCallersJson,
        legacySecret: config.serviceSecret,
        configName: "AI_SERVICE_AUTH_CALLERS_JSON",
      }),
    );
  }
}
