/**
 * @fileoverview Main router registration for AI API service.
 */

import { HealthCheckManager, type HttpServer } from "@kpss/service-core";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerChatRoutes } from "./chat.js";
import type { AiApiConfig } from "../config.js";
import type { StandaloneAiService } from "../domain/ai-service.js";

export function registerRoutes(
  server: HttpServer,
  config: AiApiConfig,
  startTime: number,
  healthManager: HealthCheckManager,
  aiService: StandaloneAiService
): void {
  registerHealthRoutes(server, healthManager, config.serviceName, startTime);
  registerMetaRoutes(server, config, startTime);
  registerChatRoutes(server, aiService);
}
