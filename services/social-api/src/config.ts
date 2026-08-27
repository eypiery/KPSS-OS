/**
 * @fileoverview Configuration schema and environment loader for Social API service.
 * Physical Isolation: Dedicated config for SOCIAL_DATABASE_URL only.
 */

export interface SocialApiConfig {
  serviceName: string;
  port: number;
  environment: "development" | "test" | "production";
  databaseUrl?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

export function loadConfig(): SocialApiConfig {
  const portStr = process.env.SOCIAL_API_PORT ?? process.env.PORT ?? "3003";
  const port = parseInt(portStr, 10);

  const envStr = process.env.NODE_ENV ?? process.env.SOCIAL_API_ENV ?? "development";
  const environment: SocialApiConfig["environment"] =
    envStr === "production" ? "production" : envStr === "test" ? "test" : "development";

  // Dedicated Social DB URL only — NEVER fall back to DATABASE_URL or GAME_DATABASE_URL
  const databaseUrl = process.env.SOCIAL_DATABASE_URL ?? process.env.TEST_SOCIAL_DATABASE_URL;

  return {
    serviceName: "kpss-social-api",
    port: Number.isNaN(port) ? 3003 : port,
    environment,
    databaseUrl,
    supabaseUrl: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}
