/**
 * @fileoverview Metadata route for Progress Service.
 */

import type { ProgressMetaDto } from "@kpss/contracts";
import type { RequestContext } from "@kpss/service-core";
import type { ProgressApiConfig } from "../config.js";

export function registerMetaRoutes(
  router: { get: (path: string, handler: (ctx: RequestContext) => unknown) => void },
  config: ProgressApiConfig,
  startTime: number,
): void {
  router.get("/v1/meta", async (): Promise<ProgressMetaDto> => {
    return {
      service: config.serviceName,
      version: "0.1.0",
      environment: config.environment,
      uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
      capabilities: {
        topicProgress: true,
        wrongAnswers: true,
        spacedRepetition: true,
        studySessions: true,
        masteryScore: true,
      },
    };
  });
}
