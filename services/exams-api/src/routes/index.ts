/**
 * @fileoverview Main route aggregator for Practice Exams API.
 */

import {
  HealthCheckManager,
  HttpServer,
  registerLearnerStateEvidenceRoute,
  type LearnerStateEvidenceSource,
  type ServiceAuthPolicy,
} from "@kpss/service-core";
import type { IExamSnapshotSource, IExamsRepository, IHistoricalResultsBaselineSource } from "../domain/types.js";
import { registerExamSnapshotRoute } from "./exam-snapshot.js";
import { registerHistoricalResultsBaselineRoute } from "./historical-results-baseline.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerExamsRoutes } from "./exams.js";
import { registerInternalExamsRoutes } from "./internal-exams.js";

/** W4-M — only a repository with the durable snapshot capability (PostgreSQL) serves the exams snapshot. */
function asExamSnapshotSource(repository: IExamsRepository): IExamSnapshotSource | undefined {
  const candidate = repository as IExamsRepository & Partial<IExamSnapshotSource>;
  return typeof candidate.getExamSnapshot === "function" ? (candidate as IExamSnapshotSource) : undefined;
}

/** W3-N1 — only a repository with the PostgreSQL learner-state evidence capability serves the evidence route. */
function asLearnerStateEvidenceSource(repository: IExamsRepository): LearnerStateEvidenceSource | undefined {
  const candidate = repository as IExamsRepository & Partial<LearnerStateEvidenceSource>;
  return typeof candidate.listLearnerStateEvidence === "function" ? (candidate as LearnerStateEvidenceSource) : undefined;
}

/** W9-B — only a repository with the PostgreSQL historical-results-baseline capability serves the baseline route. */
function asHistoricalResultsBaselineSource(repository: IExamsRepository): IHistoricalResultsBaselineSource | undefined {
  const candidate = repository as IExamsRepository & Partial<IHistoricalResultsBaselineSource>;
  return typeof candidate.listHistoricalResultsBaseline === "function" ? (candidate as IHistoricalResultsBaselineSource) : undefined;
}

export function registerRoutes(
  server: HttpServer,
  environment: string,
  repository: IExamsRepository,
  healthManager: HealthCheckManager,
  serviceName: string,
  startTime: number,
  serviceAuthPolicy: ServiceAuthPolicy,
): void {
  registerHealthRoutes(server, healthManager, serviceName, startTime);
  registerMetaRoutes(server, environment);
  registerExamsRoutes(server, repository);
  registerInternalExamsRoutes(server, repository, serviceAuthPolicy);
  const snapshotSource = asExamSnapshotSource(repository);
  if (snapshotSource) {
    registerExamSnapshotRoute(server, snapshotSource, serviceAuthPolicy);
  }
  const evidenceSource = asLearnerStateEvidenceSource(repository);
  if (evidenceSource) {
    registerLearnerStateEvidenceRoute(server, "assessment", evidenceSource, serviceAuthPolicy);
  }
  // W9-B — `assessment.get-historical-results-baseline` v1 (caller `platform-assessment` only); PostgreSQL only.
  const historicalBaselineSource = asHistoricalResultsBaselineSource(repository);
  if (historicalBaselineSource) {
    registerHistoricalResultsBaselineRoute(server, historicalBaselineSource, serviceAuthPolicy);
  }
}
