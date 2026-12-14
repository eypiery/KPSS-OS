/**
 * @fileoverview Route registration orchestrator for Planner API.
 */

import {
  HttpServer,
  createServiceAuthPolicy,
  registerLearnerStateEvidenceRoute,
  type LearnerStateEvidenceSource,
} from "@kpss/service-core";
import type { PlannerServiceConfig } from "../config.js";
import type { IPlannerClock } from "../domain/clock.js";
import type {
  IPlannerCurriculumProvider,
  IPlannerDaySnapshotSource,
  IPlannerProgressProvider,
  IPlannerRepository,
  IPlannerSettingsProvider,
} from "../domain/types.js";
import { registerPlannerDaySnapshotRoute } from "./day-snapshot.js";
import { registerHealthRoutes, type HealthRouteOptions } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerPlannerRoutes } from "./planner.js";
import type { PlannerBaselineSource } from "../domain/planner-legacy-values.js";
import { registerPlannerBaselineRoute } from "./planner-baseline.js";

/** W4-L — only a repository with the durable snapshot capability (PostgreSQL) serves the day snapshot. */
function asDaySnapshotSource(repository: IPlannerRepository): IPlannerDaySnapshotSource | undefined {
  const candidate = repository as IPlannerRepository & Partial<IPlannerDaySnapshotSource>;
  return typeof candidate.getDaySnapshot === "function" ? (candidate as IPlannerDaySnapshotSource) : undefined;
}

/** W3-N1 — only a repository with the PostgreSQL learner-state evidence capability serves the evidence route. */
function asLearnerStateEvidenceSource(repository: IPlannerRepository): LearnerStateEvidenceSource | undefined {
  const candidate = repository as IPlannerRepository & Partial<LearnerStateEvidenceSource>;
  return typeof candidate.listLearnerStateEvidence === "function" ? (candidate as LearnerStateEvidenceSource) : undefined;
}

export function registerRoutes(
  server: HttpServer,
  config: PlannerServiceConfig,
  repository: IPlannerRepository,
  clock: IPlannerClock,
  curriculumProvider: IPlannerCurriculumProvider,
  settingsProvider: IPlannerSettingsProvider,
  progressProvider: IPlannerProgressProvider,
  startTime: number,
  healthOptions?: HealthRouteOptions,
  plannerBaselineSource?: PlannerBaselineSource,
): void {
  const serviceAuthPolicy = createServiceAuthPolicy({
    registryJson: config.serviceAuthCallersJson,
    legacySecret: config.serviceSecret,
    configName: "PLANNER_SERVICE_AUTH_CALLERS_JSON",
  });
  registerHealthRoutes(server, healthOptions);
  registerMetaRoutes(server, config, startTime);
  registerPlannerRoutes(
    server,
    repository,
    clock,
    curriculumProvider,
    settingsProvider,
    progressProvider,
    serviceAuthPolicy,
  );
  const daySnapshotSource = asDaySnapshotSource(repository);
  if (daySnapshotSource) {
    registerPlannerDaySnapshotRoute(server, daySnapshotSource, serviceAuthPolicy);
  }
  const evidenceSource = asLearnerStateEvidenceSource(repository);
  if (evidenceSource) {
    registerLearnerStateEvidenceRoute(server, "planner", evidenceSource, serviceAuthPolicy);
  }
  // W8-B — `planner.get-planner-baseline` v1 (caller `platform-planner` only); only where the PostgreSQL source exists.
  if (plannerBaselineSource) registerPlannerBaselineRoute(server, plannerBaselineSource, serviceAuthPolicy);
}
