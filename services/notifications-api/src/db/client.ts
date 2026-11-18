/**
 * @fileoverview PostgreSQL connection factory and health checker for the Notifications service (W11-N).
 * Physical isolation: a dedicated client for the Notifications service's OWN database only.
 */

import postgres from "postgres";

export interface NotificationsDbOptions {
  max?: number;
  connectTimeoutSec?: number;
}

export function createNotificationsDbClient(databaseUrl: string, options?: NotificationsDbOptions): postgres.Sql {
  if (!databaseUrl || typeof databaseUrl !== "string" || databaseUrl.trim().length === 0) {
    throw new Error("createNotificationsDbClient: the Notifications database URL is required but not provided.");
  }

  return postgres(databaseUrl, {
    max: options?.max ?? 10,
    connect_timeout: options?.connectTimeoutSec ?? 5,
    prepare: false,
    onnotice: () => undefined,
  });
}

/** Checks connectivity to the Notifications PostgreSQL instance. Never throws. */
export async function checkNotificationsDbHealth(
  sql: postgres.Sql
): Promise<{ ok: boolean; latencyMs?: number; error?: string }> {
  const start = Date.now();
  try {
    await sql`SELECT 1`;
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Notifications database unreachable",
    };
  }
}
