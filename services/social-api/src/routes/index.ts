/**
 * @fileoverview Main router registration for Social API service.
 */

import { HealthCheckManager, type HttpServer } from "@kpss/service-core";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerProfileRoutes } from "./profiles.js";
import { registerFeedRoutes } from "./feed.js";
import { registerPostRoutes } from "./posts.js";
import { registerCommentRoutes } from "./comments.js";
import { registerFollowRoutes } from "./follows.js";
import { registerReactionRoutes } from "./reactions.js";
import { registerBookmarkRoutes } from "./bookmarks.js";
import { registerNotificationRoutes } from "./notifications.js";
import { registerReportRoutes } from "./reports.js";
import { registerModerationRoutes } from "./moderation.js";
import type { SocialFallbackReport } from "./health.js";
import type { SocialApiConfig } from "../config.js";
import type { StandaloneSocialService } from "../domain/social-service.js";

export function registerRoutes(
  server: HttpServer,
  config: SocialApiConfig,
  startTime: number,
  healthManager: HealthCheckManager,
  socialService: StandaloneSocialService,
  fallbacks: SocialFallbackReport = { inMemoryPersistence: false }
): void {
  registerHealthRoutes(server, healthManager, config.serviceName, startTime, fallbacks);
  registerMetaRoutes(server, config, startTime);
  registerProfileRoutes(server, socialService);
  registerFeedRoutes(server, socialService);
  registerPostRoutes(server, socialService);
  registerCommentRoutes(server, socialService);
  registerFollowRoutes(server, socialService);
  registerReactionRoutes(server, socialService);
  registerBookmarkRoutes(server, socialService);
  registerNotificationRoutes(server, socialService);
  registerReportRoutes(server, socialService);
  registerModerationRoutes(server, socialService);
}
