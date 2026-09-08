/**
 * @fileoverview Main route aggregator for Analytics API.
 */

import type postgres from "postgres";
import { HttpServer, createServiceAuthPolicy } from "@kpss/service-core";
import type { AnalyticsServiceConfig } from "../config.js";
import type { IAnalyticsReader, IInsightsRepository } from "../domain/types.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerSummaryRoutes } from "./summary.js";
import { registerSubjectRoutes } from "./subjects.js";
import { registerTopicRoutes } from "./topics.js";
import { registerTrendRoutes } from "./trends.js";
import { registerInsightRoutes } from "./insights.js";
import { registerInternalInsightRoutes } from "./internal-insights.js";
import { registerReportRoutes } from "./reports.js";

export function registerRoutes(
  server: HttpServer,
  config: AnalyticsServiceConfig,
  reader: IAnalyticsReader,
  insightsRepository: IInsightsRepository,
  dbClient?: postgres.Sql,
): void {
  registerHealthRoutes(server, dbClient);
  registerMetaRoutes(server, config.environment);
  registerSummaryRoutes(server, reader);
  registerSubjectRoutes(server, reader);
  registerTopicRoutes(server, reader);
  registerTrendRoutes(server, reader);
  registerInsightRoutes(server, reader, insightsRepository);
  registerInternalInsightRoutes(
    server,
    insightsRepository,
    createServiceAuthPolicy({
      registryJson: config.serviceAuthCallersJson,
      legacySecret: config.serviceSecret,
      configName: "ANALYTICS_SERVICE_AUTH_CALLERS_JSON",
    }),
  );
  registerReportRoutes(server, reader);
}
