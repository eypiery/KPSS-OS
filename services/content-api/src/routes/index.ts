/**
 * @fileoverview Main router registration for Content Service.
 *
 * W6-D: every content route reads A's `GenerationStoreSource` (the served generation); W6-F's version-keyed delivery
 * routes are registered on the same source (`registerDeliveryRoutes(server, { generations })`).
 */

import { HealthCheckManager, HttpServer } from "@kpss/service-core";
import type { ContentApiConfig } from "../config.js";
import type { GenerationStoreSource } from "../delivery/generation-store.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerContentRoutes } from "./content.js";
import { registerDeliveryRoutes } from "./delivery.js";
import { registerInternalGameRoutes } from "./internal-game.js";

export function registerRoutes(
  server: HttpServer,
  config: ContentApiConfig,
  startTime: number,
  healthManager: HealthCheckManager,
  generations: GenerationStoreSource,
): void {
  registerHealthRoutes(server, healthManager, config.serviceName, startTime);
  registerMetaRoutes(server, config, startTime, { generations });
  registerContentRoutes(server, { generations });
  registerInternalGameRoutes(server, config, { generations });
  registerDeliveryRoutes(server, { generations });
}
