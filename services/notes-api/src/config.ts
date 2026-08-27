/**
 * @fileoverview Notes Service configuration and environment schema.
 */

import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const configSchema = z.object({
  port: z.coerce.number().default(3007),
  environment: z.enum(["development", "test", "production"]).default("development"),
  serviceName: z.string().default("kpss-notes-api"),
  supabaseUrl: z.string().url().optional(),
  supabaseJwtSecret: z.string().min(8).optional(),
});

export type NotesServiceConfig = z.infer<typeof configSchema>;

export function loadConfig(): NotesServiceConfig {
  return configSchema.parse({
    port: process.env.NOTES_API_PORT || process.env.PORT,
    environment: process.env.NODE_ENV,
    serviceName: process.env.SERVICE_NAME,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
    supabaseJwtSecret: process.env.SUPABASE_JWT_SECRET,
  });
}
