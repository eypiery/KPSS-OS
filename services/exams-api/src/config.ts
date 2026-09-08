/**
 * @fileoverview Practice Exams Service configuration and environment schema.
 * Dedicated database URL for physical isolation.
 */

import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const configSchema = z.object({
  port: z.coerce.number().default(3007),
  environment: z.enum(["development", "test", "production"]).default("development"),
  serviceName: z.string().default("kpss-exams-api"),
  supabaseUrl: z.string().url().optional(),
  supabaseJwtSecret: z.string().min(8).optional(),
  examsDatabaseUrl: z.string().min(1).optional(),
  /** Stage-1 caller -> Exams credential registry. */
  serviceAuthCallersJson: z.string().optional(),
  /** Stage-0 compatibility secret for Exams internal routes. */
  serviceSecret: z.string().optional(),
});

export type ExamsServiceConfig = z.infer<typeof configSchema>;

export function loadConfig(): ExamsServiceConfig {
  return configSchema.parse({
    port: process.env.EXAMS_API_PORT || process.env.PORT,
    environment: process.env.NODE_ENV,
    serviceName: process.env.SERVICE_NAME,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
    supabaseJwtSecret: process.env.SUPABASE_JWT_SECRET,
    examsDatabaseUrl: process.env.EXAMS_DATABASE_URL || process.env.TEST_EXAMS_DATABASE_URL,
    serviceAuthCallersJson: process.env.EXAMS_SERVICE_AUTH_CALLERS_JSON,
    serviceSecret: process.env.EXAMS_SERVICE_SECRET,
  });
}
