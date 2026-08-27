/**
 * @fileoverview Metadata route for Content Service.
 */

import type { ContentMetaDto } from "@kpss/contracts";
import { HttpServer } from "@kpss/service-core";
import { getContentVersion } from "@kpss/study-content";
import type { ContentApiConfig } from "../config.js";

export function registerMetaRoutes(
  server: HttpServer,
  config: ContentApiConfig,
  startTime: number,
): void {
  server.get("/v1/meta", async (): Promise<ContentMetaDto> => {
    const cv = getContentVersion();
    return {
      service: config.serviceName,
      version: "1.0.0",
      environment: config.environment,
      uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
      contentVersion: cv,
      capabilities: {
        subjects: true,
        topics: true,
        outlines: true,
        gameQuestionSets: true,
      },
    };
  });
}
