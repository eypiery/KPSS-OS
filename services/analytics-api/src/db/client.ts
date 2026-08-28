/**
 * @fileoverview PostgreSQL client factory + health ping for the Standalone Analytics / Insights Service.
 * Physical Isolation: connects strictly to ANALYTICS_DATABASE_URL / TEST_ANALYTICS_DATABASE_URL
 * with ZERO fallback to the Core DATABASE_URL or any sibling service database URL.
 *
 * INSIGHTS-DB-FOUNDATION-A — persistence client for dedicated Analytics database.
 */

import postgres from "postgres";

export interface AnalyticsDbClientOptions {
  databaseUrl: string;
  maxConnections?: number;
  idleTimeout?: number;
  connectTimeout?: number;
}

export function createAnalyticsDbClient(options: AnalyticsDbClientOptions): postgres.Sql {
  const { databaseUrl } = options;
  if (!databaseUrl || typeof databaseUrl !== "string" || databaseUrl.trim().length === 0) {
    throw new Error(
      "createAnalyticsDbClient: ANALYTICS_DATABASE_URL is required but was empty. Analytics refuses to connect without a dedicated database.",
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

export async function pingAnalyticsDb(sql: postgres.Sql): Promise<boolean> {
  try {
    const result = await sql`SELECT 1 as ping`;
    return result.length > 0 && Number(result[0].ping) === 1;
  } catch {
    return false;
  }
}
