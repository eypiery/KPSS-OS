/**
 * @fileoverview `/v1/meta` for the Notifications API (W11-N). The only non-health route: there is NO user route
 * (D-W11-3: the in-app inbox stays in Social for Wave 11). The capability report is truthful: records and deliveries
 * exist; the worker is a separate process, off by default; channels are mocks only (D-W11-14).
 */

import type { HttpServer } from "@kpss/service-core";
import type { NotificationsApiConfig } from "../app-config.js";

export interface NotificationsMetaDto {
  service: string;
  version: string;
  environment: NotificationsApiConfig["environment"];
  uptimeSeconds: number;
  capabilities: {
    durableRecord: true;
    channels: string[];
    mockChannelsOnly: true;
    deliveryWorkerEnabled: boolean;
    userRoutes: false;
  };
}

export function registerMetaRoutes(server: HttpServer, config: NotificationsApiConfig, startTime: number): void {
  server.get("/v1/meta", (): NotificationsMetaDto => ({
    service: config.serviceName,
    version: "1.0.0",
    environment: config.environment,
    uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
    capabilities: {
      durableRecord: true,
      channels: [...config.enabledChannels],
      mockChannelsOnly: true,
      deliveryWorkerEnabled: config.deliveryWorkerEnabled,
      userRoutes: false,
    },
  }));
}
