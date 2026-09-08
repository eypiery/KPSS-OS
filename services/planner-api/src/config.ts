/**
 * @fileoverview Configuration loader for Planner Service.
 */

export interface PlannerServiceConfig {
  port: number;
  environment: string;
  serviceName: string;
  databaseUrl?: string;
  settingsApiBaseUrl?: string;
  contentApiBaseUrl?: string;
  progressApiBaseUrl?: string;
  /** Stage-1 caller -> Planner credential registry. */
  serviceAuthCallersJson?: string;
  /** Stage-0 compatibility secret for Planner internal routes. */
  serviceSecret?: string;
  /** Pair credential Planner presents to Progress internal routes. */
  progressServiceSecret?: string;
}

export function loadConfig(): PlannerServiceConfig {
  return {
    port: Number.parseInt(process.env.PLANNER_API_PORT || "3009", 10),
    environment: process.env.NODE_ENV || "development",
    serviceName: "kpss-planner-api",
    databaseUrl: process.env.PLANNER_DATABASE_URL ?? process.env.TEST_PLANNER_DATABASE_URL,
    settingsApiBaseUrl: process.env.SETTINGS_API_BASE_URL || "http://127.0.0.1:3008",
    contentApiBaseUrl: process.env.CONTENT_API_BASE_URL || "http://127.0.0.1:3004",
    progressApiBaseUrl: process.env.PROGRESS_API_BASE_URL || "http://127.0.0.1:3005",
    serviceAuthCallersJson: process.env.PLANNER_SERVICE_AUTH_CALLERS_JSON,
    serviceSecret: process.env.PLANNER_SERVICE_SECRET,
    progressServiceSecret: process.env.PROGRESS_SERVICE_SECRET,
  };
}
