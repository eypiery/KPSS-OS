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
  });
}
