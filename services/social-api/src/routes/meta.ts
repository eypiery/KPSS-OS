/**
 * @fileoverview Metadata routes for standalone Social API service.
 */

import type { SocialMetaDto } from "@kpss/contracts";
import type { HttpServer } from "@kpss/service-core";
import type { SocialApiConfig } from "../config.js";

export function registerMetaRoutes(
  server: HttpServer,
  config: SocialApiConfig,
  startTime: number
): void {
  server.get("/v1/meta", (): SocialMetaDto => {
    const uptimeSeconds = Math.floor((Date.now() - startTime) / 1000);
    return {
      service: config.serviceName,
      version: "1.0.0",
      environment: config.environment,
      uptimeSeconds,
      capabilities: {
        profiles: true,
        feed: true,
        posts: true,
        comments: true,
        reactions: true,
        bookmarks: true,
        notifications: true,
      },
    };
  });
}
