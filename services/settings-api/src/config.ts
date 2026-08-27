/**
 * @fileoverview Settings API configuration loader.
 */

export interface SettingsApiConfig {
  port: number;
  environment: string;
  serviceName: string;
  databaseUrl?: string;
}

export function loadConfig(): SettingsApiConfig {
  return {
    port: Number.parseInt(process.env.SETTINGS_API_PORT || "3008", 10),
    environment: process.env.NODE_ENV || "development",
    serviceName: "kpss-settings-api",
    databaseUrl: process.env.DATABASE_URL,
  };
}
