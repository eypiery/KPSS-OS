/**
 * @fileoverview PostgreSQL client factory + health ping for the Settings Service.
 * Physical Isolation: connects strictly to SETTINGS_DATABASE_URL with ZERO
 * fallback to the Core DATABASE_URL or any sibling service database URL.
 *
 * SETTINGS-DB-FOUNDATION-A — this client backs the dedicated Settings database.
 * It is NOT wired into the default runtime yet (see app.ts): production/start
 * still use TemporaryCoreSettingsRepository until SETTINGS-CUTOVER-A.
 */

import postgres from "postgres";

export interface SettingsDbClientOptions {
  databaseUrl: string;
  maxConnections?: number;
  idleTimeout?: number;
  connectTimeout?: number;
}

export function createSettingsDbClient(options: SettingsDbClientOptions): postgres.Sql {
  const { databaseUrl } = options;
  if (!databaseUrl || typeof databaseUrl !== "string" || databaseUrl.trim().length === 0) {
    throw new Error(
      "createSettingsDbClient: SETTINGS_DATABASE_URL is required but was empty. Settings refuses to connect without a dedicated database.",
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

export async function pingSettingsDb(sql: postgres.Sql): Promise<boolean> {
  try {
    const result = await sql`SELECT 1 as ping`;
    return result.length > 0 && Number(result[0].ping) === 1;
  } catch {
    return false;
  }
}
