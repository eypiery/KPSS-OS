/**
 * @fileoverview Main route aggregator for Analytics API.
 */

import { HttpServer } from "@kpss/service-core";
import type { IAnalyticsReader } from "../domain/types.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerSummaryRoutes } from "./summary.js";
import { registerSubjectRoutes } from "./subjects.js";
import { registerTopicRoutes } from "./topics.js";
import { registerTrendRoutes } from "./trends.js";
import { registerInsightRoutes } from "./insights.js";
import { registerReportRoutes } from "./reports.js";

export function registerRoutes(
  server: HttpServer,
  environment: string,
  reader: IAnalyticsReader,
): void {
  registerHealthRoutes(server);
  registerMetaRoutes(server, environment);
  registerSummaryRoutes(server, reader);
  registerSubjectRoutes(server, reader);
  registerTopicRoutes(server, reader);
  registerTrendRoutes(server, reader);
  registerInsightRoutes(server, reader);
  registerReportRoutes(server, reader);
}
