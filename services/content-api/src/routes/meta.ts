/**
 * @fileoverview Metadata route for Content Service (W6-D: `contentVersion` comes from the served generation).
 *
 * `contentVersion` = the served `catalog` artifact's legacy version plus the additive `generationId`
 * (`$.contentVersion.generationId`, D-W6-8) — never a top-level `generationId`. No servable generation → 503 `no-store`.
 */

import type { ContentMetaDto } from "@kpss/contracts";
import type { HttpServer } from "@kpss/service-core";
import type { ContentApiConfig } from "../config.js";
import { noStoreUnavailableResponse } from "../delivery/http/cache-policy.js";
import { contentVersionOf, servedCatalog, type LegacyRouteDeps } from "./content.js";

export function registerMetaRoutes(
  server: HttpServer,
  config: ContentApiConfig,
  startTime: number,
  deps: LegacyRouteDeps,
): void {
  server.get("/v1/meta", (): ContentMetaDto | Response => {
    const served = servedCatalog(deps.generations);
    if (!served) return noStoreUnavailableResponse();
    return {
      service: config.serviceName,
      version: "1.0.0",
      environment: config.environment,
      uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
      contentVersion: contentVersionOf(served),
      capabilities: {
        subjects: true,
        topics: true,
        outlines: true,
        gameQuestionSets: true,
      },
    };
  });
}
