/**
 * @fileoverview Metadata REST route (/v1/meta).
 */

import type { NotesMetaDto } from "@kpss/contracts";
import { HttpServer } from "@kpss/service-core";

export function registerMetaRoutes(server: HttpServer, environment: string): void {
  const startTime = Date.now();

  server.get("/v1/meta", async (): Promise<NotesMetaDto> => {
    return {
      service: "kpss-notes-api",
      version: "0.1.0",
      environment,
      uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
      capabilities: {
        notesCrud: true,
        search: true,
        pinning: true,
      },
    };
  });
}
