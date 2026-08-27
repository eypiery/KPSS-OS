/**
 * @fileoverview Service metadata endpoint for Settings Service.
 */

import type { SettingsMetaDto } from "@kpss/contracts";
import { HttpServer } from "@kpss/service-core";
import type { SettingsApiConfig } from "../config.js";

export function registerMetaRoutes(server: HttpServer, config: SettingsApiConfig, startTime: number): void {
  server.get("/meta", async (): Promise<SettingsMetaDto> => {
    return {
      service: config.serviceName,
      version: "0.1.0",
      environment: config.environment,
      uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
      capabilities: {
        userSettings: true,
        defaultProvisioning: true,
        themeManagement: true,
      },
    };
  });
}
