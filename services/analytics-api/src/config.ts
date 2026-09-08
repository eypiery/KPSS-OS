/**
 * @fileoverview Analytics Service configuration and environment schema.
 */

import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const configSchema = z.object({
  port: z.coerce.number().default(3006),
  environment: z.enum(["development", "test", "production"]).default("development"),
  serviceName: z.string().default("kpss-analytics-api"),
  supabaseUrl: z.string().url().optional(),
  supabaseJwtSecret: z.string().min(8).optional(),
  progressApiBaseUrl: z.string().url().default("http://127.0.0.1:3005"),
  /**
   * INSIGHTS-CUTOVER-A — the dedicated Analytics database is the runtime
   * persistence source for the `insights` table (PostgresInsightsRepository).
   * Fail-closed: the service refuses to start with a Postgres repository if
   * this is missing. No fallback to the Core DATABASE_URL.
   */
  analyticsDatabaseUrl: z.string().min(1).optional(),
  /** Stage-1 caller -> Analytics credential registry. */
  serviceAuthCallersJson: z.string().optional(),
  /** Stage-0 compatibility secret for Analytics internal routes. */
  serviceSecret: z.string().optional(),
});

export type AnalyticsServiceConfig = z.infer<typeof configSchema>;

export function loadConfig(): AnalyticsServiceConfig {
  return configSchema.parse({
    port: process.env.ANALYTICS_API_PORT || process.env.PORT,
    environment: process.env.NODE_ENV,
    serviceName: process.env.SERVICE_NAME,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
    supabaseJwtSecret: process.env.SUPABASE_JWT_SECRET,
    progressApiBaseUrl: process.env.PROGRESS_API_BASE_URL,
    analyticsDatabaseUrl: process.env.ANALYTICS_DATABASE_URL ?? process.env.TEST_ANALYTICS_DATABASE_URL,
    serviceAuthCallersJson: process.env.ANALYTICS_SERVICE_AUTH_CALLERS_JSON,
    serviceSecret: process.env.ANALYTICS_SERVICE_SECRET,
  });
}
