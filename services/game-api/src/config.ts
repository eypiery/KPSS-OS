/**
 * @fileoverview Configuration schema and environment loader for Game API service.
 */

export interface GameApiConfig {
  serviceName: string;
  port: number;
  environment: "development" | "test" | "production";
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

export function loadConfig(): GameApiConfig {
  const portStr = process.env.GAME_API_PORT ?? process.env.PORT ?? "3001";
  const port = parseInt(portStr, 10);

  const envStr = process.env.NODE_ENV ?? process.env.GAME_API_ENV ?? "development";
  const environment: GameApiConfig["environment"] =
    envStr === "production" ? "production" : envStr === "test" ? "test" : "development";

  return {
    serviceName: "kpss-game-api",
    port: Number.isNaN(port) ? 3001 : port,
    environment,
    supabaseUrl: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}
