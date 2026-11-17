/**
 * @fileoverview Configuration loader for Content Service.
 *
 * W6-E (WAVE6_EXECUTION_BRIEF §4 W6-E): content-api serves immutable content generations from a generations root and
 * holds no database connection. This file is the ONLY place the serving process reads its environment; it reads
 * `process.env` literally (boundary pin `calleeRegistrySlots` requires the literal
 * `process.env.CONTENT_SERVICE_AUTH_CALLERS_JSON` here), so a caller that needs a different env — such as the W6-X0
 * driver, which is its own child process — assigns `process.env` before calling `startContentApi`.
 *
 *   - `contentGenerationsDir`   `CONTENT_GENERATIONS_DIR`, default = W6-A's `BAKED_GENERATIONS_DIR` (imported, never
 *                               recomputed);
 *   - `contentGenerationPollMs` `CONTENT_GENERATION_POLL_MS`, default 30 000; a value that is not a positive integer is
 *                               refused (fail closed, never a silent default).
 *
 * The dead `supabaseUrl` / `supabaseAnonKey` fields were dropped: content-api reads no Supabase, database or platform
 * variable (fenced by `__tests__/content-api-no-db-fence.test.ts`).
 */

import { BAKED_GENERATIONS_DIR } from "./delivery/pointer.js";

export const DEFAULT_CONTENT_GENERATION_POLL_MS = 30_000;
/** Upper bound for the poll interval (one day): a larger value is almost certainly a unit mistake. */
export const MAX_CONTENT_GENERATION_POLL_MS = 86_400_000;

export interface ContentApiConfig {
  serviceName: string;
  port: number;
  host: string;
  environment: string;
  serviceAuthCallersJson?: string;
  serviceSecret?: string;
  /** The generations root served from (`<root>/CURRENT.json` + `<root>/<seq 6 digits>/`). */
  contentGenerationsDir: string;
  /** How often the generation resolver re-reads `CURRENT.json`, in milliseconds. */
  contentGenerationPollMs: number;
}

/** Parses `CONTENT_GENERATION_POLL_MS`; unset or empty → the default; anything else must be a positive integer. */
export function parseContentGenerationPollMs(raw: string | undefined): number {
  if (raw === undefined || raw === "") return DEFAULT_CONTENT_GENERATION_POLL_MS;
  if (!/^[0-9]+$/.test(raw)) {
    throw new Error("CONTENT_GENERATION_POLL_MS must be a positive integer number of milliseconds");
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_CONTENT_GENERATION_POLL_MS) {
    throw new Error(`CONTENT_GENERATION_POLL_MS must be between 1 and ${MAX_CONTENT_GENERATION_POLL_MS}`);
  }
  return value;
}

export function loadConfig(): ContentApiConfig {
  return {
    serviceName: "kpss-content-api",
    port: parseInt(process.env.CONTENT_API_PORT || "3004", 10),
    host: process.env.CONTENT_API_HOST || "0.0.0.0",
    environment: process.env.NODE_ENV || "development",
    serviceAuthCallersJson: process.env.CONTENT_SERVICE_AUTH_CALLERS_JSON,
    serviceSecret: process.env.CONTENT_SERVICE_SECRET,
    contentGenerationsDir: process.env.CONTENT_GENERATIONS_DIR || BAKED_GENERATIONS_DIR,
    contentGenerationPollMs: parseContentGenerationPollMs(process.env.CONTENT_GENERATION_POLL_MS),
  };
}
