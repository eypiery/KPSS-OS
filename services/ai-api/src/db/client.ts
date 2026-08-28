/**
 * @fileoverview PostgreSQL connection factory and health checker for AI Coach Persistence Service.
 * Physical Isolation: Dedicated client for AI_DATABASE_URL / TEST_AI_DATABASE_URL only.
 * Strict fail-closed: ZERO fallback to Core DATABASE_URL or sibling service databases.
 */

import postgres from "postgres";

export interface AiDbOptions {
  max?: number;
  connectTimeoutSec?: number;
}

export function createAiDbClient(databaseUrl: string, options?: AiDbOptions): postgres.Sql {
  if (!databaseUrl || typeof databaseUrl !== "string" || databaseUrl.trim().length === 0) {
    throw new Error("createAiDbClient: AI_DATABASE_URL is required but not provided. Fail-closed.");
  }

  return postgres(databaseUrl, {
    max: options?.max ?? 10,
    connect_timeout: options?.connectTimeoutSec ?? 5,
    prepare: false,
  });
}

/**
 * Checks connection health to AI Coach PostgreSQL instance.
 */
export async function checkAiDbHealth(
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
      error: err instanceof Error ? err.message : "AI database unreachable",
    };
  }
}
