/**
 * @fileoverview PostgreSQL client factory and connection health check for Planner Service.
 * Physical Isolation: Connects strictly to PLANNER_DATABASE_URL with zero fallback to Core DATABASE_URL.
 */

import postgres from "postgres";

export interface PlannerDbClientOptions {
  databaseUrl: string;
  maxConnections?: number;
  idleTimeout?: number;
  connectTimeout?: number;
}

export function createPlannerDbClient(options: PlannerDbClientOptions): postgres.Sql {
  const { databaseUrl } = options;
  if (!databaseUrl || typeof databaseUrl !== "string" || databaseUrl.trim().length === 0) {
    throw new Error(
      "createPlannerDbClient: PLANNER_DATABASE_URL is required but was empty. Planner refuses to start without a dedicated database.",
    );
  }

  return postgres(databaseUrl, {
    max: options.maxConnections ?? 10,
    idle_timeout: options.idleTimeout ?? 20,
    connect_timeout: options.connectTimeout ?? 10,
    prepare: false,
    transform: {
      undefined: null,
    },
  });
}

export async function pingPlannerDb(sql: postgres.Sql): Promise<boolean> {
  try {
    const result = await sql`SELECT 1 as ping`;
    return result.length > 0 && Number(result[0].ping) === 1;
  } catch {
    return false;
  }
}
