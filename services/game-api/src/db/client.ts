/**
 * @fileoverview PostgreSQL connection factory and health checker for Game Service.
 * Physical Isolation: Dedicated client for GAME_DATABASE_URL only.
 */

import postgres from "postgres";

export interface GameDbOptions {
  max?: number;
  connectTimeoutSec?: number;
}

export function createGameDbClient(databaseUrl: string, options?: GameDbOptions): postgres.Sql {
  if (!databaseUrl || typeof databaseUrl !== "string" || databaseUrl.trim().length === 0) {
    throw new Error("createGameDbClient: GAME_DATABASE_URL is required but not provided.");
  }

  return postgres(databaseUrl, {
    max: options?.max ?? 10,
    connect_timeout: options?.connectTimeoutSec ?? 5,
    prepare: false,
  });
}

/**
 * Checks connection health to Game PostgreSQL instance.
 */
export async function checkGameDbHealth(sql: postgres.Sql): Promise<{ ok: boolean; latencyMs?: number; error?: string }> {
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
      error: err instanceof Error ? err.message : "Game database unreachable",
    };
  }
}
