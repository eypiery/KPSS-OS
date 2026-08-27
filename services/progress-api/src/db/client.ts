/**
 * @fileoverview PostgreSQL connection factory and health checker for Progress Service.
 * Physical Isolation: Dedicated client for PROGRESS_DATABASE_URL only.
 */

import postgres from "postgres";

export interface ProgressDbOptions {
  max?: number;
  connectTimeoutSec?: number;
}

export function createProgressDbClient(databaseUrl: string, options?: ProgressDbOptions): postgres.Sql {
  if (!databaseUrl || typeof databaseUrl !== "string" || databaseUrl.trim().length === 0) {
    throw new Error("createProgressDbClient: PROGRESS_DATABASE_URL is required but not provided.");
  }

  return postgres(databaseUrl, {
    max: options?.max ?? 10,
    connect_timeout: options?.connectTimeoutSec ?? 5,
    prepare: false,
  });
}

/**
 * Checks connection health to Progress PostgreSQL instance.
 */
export async function checkProgressDbHealth(
  sql: postgres.Sql,
): Promise<{ ok: boolean; latencyMs?: number; error?: string }> {
  const start = Date.now();
  try {
    await sql`SELECT 1`;
    return {
      ok: true,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Progress database unreachable",
    };
  }
}
