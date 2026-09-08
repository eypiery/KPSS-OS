/**
 * @fileoverview Configuration loader for standalone Progress API Service.
 */

import dotenv from "dotenv";

dotenv.config();

export interface ProgressApiConfig {
  serviceName: string;
  port: number;
  environment: "development" | "production" | "test";
  jwtSecret?: string;
  serviceAuthCallersJson?: string;
  serviceSecret?: string;
  databaseUrl?: string;
}

export function loadConfig(): ProgressApiConfig {
  const port = Number.parseInt(process.env.PROGRESS_API_PORT || "3005", 10);
  const environment = (process.env.NODE_ENV || "development") as ProgressApiConfig["environment"];
  const jwtSecret = process.env.SUPABASE_JWT_SECRET || process.env.JWT_SECRET;
  const serviceAuthCallersJson = process.env.PROGRESS_SERVICE_AUTH_CALLERS_JSON;
  const serviceSecret = process.env.PROGRESS_SERVICE_SECRET;
  const databaseUrl = process.env.PROGRESS_DATABASE_URL || process.env.TEST_PROGRESS_DATABASE_URL;

  return {
    serviceName: "kpss-progress-api",
    port,
    environment,
    jwtSecret,
    serviceAuthCallersJson,
    serviceSecret,
    databaseUrl,
  };
}
