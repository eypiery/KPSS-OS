/**
 * @fileoverview Configuration schema and environment loader for Game API service.
 * Enforces strict physical database separation: reads ONLY GAME_DATABASE_URL / TEST_GAME_DATABASE_URL.
 */

export interface GameApiConfig {
  serviceName: string;
  port: number;
  environment: "development" | "test" | "production";
  databaseUrl?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  contentApiBaseUrl?: string;
  contentApiServiceSecret?: string;
}

export function loadConfig(): GameApiConfig {
  const portStr = process.env.GAME_API_PORT ?? process.env.PORT ?? "3001";
  const port = parseInt(portStr, 10);

  const envStr = process.env.NODE_ENV ?? process.env.GAME_API_ENV ?? "development";
  const environment: GameApiConfig["environment"] =
    envStr === "production" ? "production" : envStr === "test" ? "test" : "development";

  // PHYSICAL ISOLATION: Never read or fallback to Core DATABASE_URL / TEST_DATABASE_URL
  const databaseUrl =
    process.env.GAME_DATABASE_URL ??
    (environment === "test" ? process.env.TEST_GAME_DATABASE_URL : undefined);

  return {
    serviceName: "kpss-game-api",
    port: Number.isNaN(port) ? 3001 : port,
    environment,
    databaseUrl,
    supabaseUrl: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    contentApiBaseUrl: process.env.CONTENT_API_BASE_URL,
    contentApiServiceSecret: process.env.CONTENT_SERVICE_SECRET,
  };
}
