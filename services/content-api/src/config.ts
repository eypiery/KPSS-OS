/**
 * @fileoverview Configuration loader for Content Service.
 */

export interface ContentApiConfig {
  serviceName: string;
  port: number;
  host: string;
  environment: string;
  serviceAuthCallersJson?: string;
  serviceSecret?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

export function loadConfig(): ContentApiConfig {
  return {
    serviceName: "kpss-content-api",
    port: parseInt(process.env.CONTENT_API_PORT || "3004", 10),
    host: process.env.CONTENT_API_HOST || "0.0.0.0",
    environment: process.env.NODE_ENV || "development",
    serviceAuthCallersJson: process.env.CONTENT_SERVICE_AUTH_CALLERS_JSON,
    serviceSecret: process.env.CONTENT_SERVICE_SECRET,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}
