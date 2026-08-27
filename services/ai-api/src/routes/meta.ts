/**
 * @fileoverview Metadata routes for standalone AI API service.
 */

import type { AiMetaDto } from "@kpss/contracts";
import type { HttpServer } from "@kpss/service-core";
import type { AiApiConfig } from "../config.js";

export function registerMetaRoutes(
  server: HttpServer,
  config: AiApiConfig,
  startTime: number
): void {
  server.get("/v1/meta", (): AiMetaDto => {
    const uptimeSeconds = Math.floor((Date.now() - startTime) / 1000);
    return {
      service: config.serviceName,
      version: "1.0.0",
      environment: config.environment,
      uptimeSeconds,
      capabilities: {
        textGeneration: true,
        vision: true,
        safety: true,
        streaming: true,
      },
    };
  });
}
