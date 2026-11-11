/**
 * @fileoverview Main route aggregator for Analytics API.
 */

import type postgres from "postgres";
import { HttpServer, createServiceAuthPolicy } from "@kpss/service-core";
import type { AnalyticsServiceConfig } from "../config.js";
import type { IAnalyticsReader, IInsightSnapshotSource, IInsightsRepository } from "../domain/types.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerSummaryRoutes } from "./summary.js";
import { registerSubjectRoutes } from "./subjects.js";
import { registerTopicRoutes } from "./topics.js";
import { registerTrendRoutes } from "./trends.js";
import { registerInsightRoutes } from "./insights.js";
import { registerInternalInsightRoutes } from "./internal-insights.js";
import { registerReportRoutes } from "./reports.js";
import { registerInsightSnapshotRoute } from "./insight-snapshot.js";

/** W4-N — only a repository with the durable snapshot capability (PostgreSQL) serves the insight snapshot. */
function asInsightSnapshotSource(repository: IInsightsRepository): IInsightSnapshotSource | undefined {
  const candidate = repository as IInsightsRepository & Partial<IInsightSnapshotSource>;
  return typeof candidate.getInsightSnapshot === "function" ? (candidate as IInsightSnapshotSource) : undefined;
}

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
  const serviceAuthPolicy = createServiceAuthPolicy({
    registryJson: config.serviceAuthCallersJson,
    legacySecret: config.serviceSecret,
    configName: "ANALYTICS_SERVICE_AUTH_CALLERS_JSON",
  });
  registerInternalInsightRoutes(server, insightsRepository, serviceAuthPolicy);
  // W4-N — `GET /v1/internal/insights/snapshot` for the read-api caller (same ANALYTICS_SERVICE_AUTH_CALLERS_JSON
  // registry, endpoint-level allowlist in snapshot-caller-policy.ts).
  const snapshotSource = asInsightSnapshotSource(insightsRepository);
  if (snapshotSource) {
    registerInsightSnapshotRoute(server, snapshotSource, serviceAuthPolicy);
  }
  registerReportRoutes(server, reader);
}
