/**
 * @fileoverview Settings API configuration loader.
 */

export interface SettingsApiConfig {
  port: number;
  environment: string;
  serviceName: string;
  /**
   * Current runtime persistence — the Core database, via
   * TemporaryCoreSettingsRepository. Stays until SETTINGS-CUTOVER-A.
   */
  databaseUrl?: string;
  /**
   * SETTINGS-DB-FOUNDATION-A — the dedicated Settings database. Present so the
   * migrate command, tests, and a future Postgres-backed factory can reach it;
   * it is NOT wired into the default repository selection yet (see app.ts).
   */
  settingsDatabaseUrl?: string;
}

export function loadConfig(): SettingsApiConfig {
  return {
    port: Number.parseInt(process.env.SETTINGS_API_PORT || "3008", 10),
    environment: process.env.NODE_ENV || "development",
    serviceName: "kpss-settings-api",
    databaseUrl: process.env.DATABASE_URL,
    settingsDatabaseUrl: process.env.SETTINGS_DATABASE_URL ?? process.env.TEST_SETTINGS_DATABASE_URL,
  };
}
