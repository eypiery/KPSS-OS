/**
 * @fileoverview Main router registration for Progress Service.
 */

import { HealthCheckManager, HttpServer, createServiceAuthPolicy } from "@kpss/service-core";
import type { ProgressApiConfig } from "../config.js";
import type { ProgressRepositories } from "../domain/types.js";
import { registerHealthRoutes } from "./health.js";
import { registerMetaRoutes } from "./meta.js";
import { registerProgressRoutes } from "./progress.js";
import { registerWrongAnswerRoutes } from "./wrong-answers.js";
import { registerReviewRoutes } from "./reviews.js";
import { registerStudySessionRoutes } from "./study-sessions.js";
import { registerInternalProgressRoutes } from "./internal.js";

export function registerRoutes(
  server: HttpServer,
  config: ProgressApiConfig,
  startTime: number,
  healthManager: HealthCheckManager,
  repositories: ProgressRepositories,
): void {
  registerHealthRoutes(server, healthManager, config.serviceName, startTime);
  registerMetaRoutes(server, config, startTime);
  registerProgressRoutes(server, repositories.progress, repositories.system);
  registerWrongAnswerRoutes(server, repositories.wrongAnswers);
  registerReviewRoutes(server, repositories.sr);
  registerStudySessionRoutes(server, repositories.studySessions);
  registerInternalProgressRoutes(
    server,
    repositories,
    createServiceAuthPolicy({
      registryJson: config.serviceAuthCallersJson,
      legacySecret: config.serviceSecret,
      configName: "PROGRESS_SERVICE_AUTH_CALLERS_JSON",
    }),
  );
}
