/**
 * @fileoverview PostgreSQL connection factories of the Read API & Operational
 * Projections capability (W4-B). Physical isolation: a dedicated client for
 * READ_API_DATABASE_URL (the L4 store) and a separate, transport-only client for
 * the event backbone. Neither is ever pointed at a source domain's database.
 */

import postgres from "postgres";

export interface ReadApiDbOptions {
  max?: number;
  connectTimeoutSec?: number;
}

/** The L4 operational read store client. `prepare: false` — same discipline as the other Node services. */
export function createReadApiDbClient(databaseUrl: string, options?: ReadApiDbOptions): postgres.Sql {
  if (!databaseUrl || typeof databaseUrl !== "string" || databaseUrl.trim().length === 0) {
    throw new Error("createReadApiDbClient: READ_API_DATABASE_URL is required but not provided.");
  }
  return postgres(databaseUrl, {
    max: options?.max ?? 10,
    connect_timeout: options?.connectTimeoutSec ?? 5,
    prepare: false,
  });
}

/** A transport-only client for the event backbone DB (reads `event_backbone.messages`, acks via `consumer_receipts`). */
export function createBackboneClient(databaseUrl: string, options?: ReadApiDbOptions): postgres.Sql {
  if (!databaseUrl || typeof databaseUrl !== "string" || databaseUrl.trim().length === 0) {
    throw new Error("createBackboneClient: EVENT_BACKBONE_DATABASE_URL is required but not provided.");
  }
  return postgres(databaseUrl, {
    max: options?.max ?? 2,
    connect_timeout: options?.connectTimeoutSec ?? 5,
    prepare: false,
  });
}

/** Connection health of the L4 store. */
export async function checkReadApiDbHealth(
  sql: postgres.Sql,
): Promise<{ ok: boolean; latencyMs?: number; error?: string }> {
  const start = Date.now();
  try {
    await sql`SELECT 1`;
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Read API database unreachable",
    };
  }
}
