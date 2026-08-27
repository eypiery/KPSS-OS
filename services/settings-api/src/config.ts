/**
 * @fileoverview Settings API configuration loader.
 */

export interface SettingsApiConfig {
  port: number;
  environment: string;
  serviceName: string;
  /**
   * SETTINGS-CUTOVER-A — the dedicated Settings database is now the runtime
   * persistence source (PostgresSettingsRepository). Fail-closed: the service
   * refuses to start with a Postgres repository if this is missing. No fallback
   * to the Core DATABASE_URL.
   */
  settingsDatabaseUrl?: string;
  /**
   * Shared secret authenticating trusted internal callers (nightly cron) to the
   * Settings internal routes. `x-service-auth`, constant-time compared.
   */
  serviceSecret?: string;
}

export function loadConfig(): SettingsApiConfig {
  return {
    port: Number.parseInt(process.env.SETTINGS_API_PORT || "3008", 10),
    environment: process.env.NODE_ENV || "development",
    serviceName: "kpss-settings-api",
    settingsDatabaseUrl: process.env.SETTINGS_DATABASE_URL ?? process.env.TEST_SETTINGS_DATABASE_URL,
    serviceSecret: process.env.SETTINGS_SERVICE_SECRET,
  };
}
