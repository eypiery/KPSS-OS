/**
 * @fileoverview Configuration schema and environment loader for AI API service.
 * Enforces secrets isolation: NVIDIA_NIM_API_KEY lives strictly in AI service runtime.
 */

export interface AiApiConfig {
  serviceName: string;
  port: number;
  environment: "development" | "test" | "production";
  nvidiaApiKey?: string;
  nvidiaBaseUrl?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  fakeAiEnabled?: boolean;
  databaseUrl?: string;
  serviceAuthCallersJson?: string;
  serviceSecret?: string;
}

export function loadConfig(): AiApiConfig {
  const portStr = process.env.AI_API_PORT ?? process.env.PORT ?? "3002";
  const port = parseInt(portStr, 10);

  const envStr = process.env.NODE_ENV ?? process.env.AI_API_ENV ?? "development";
  const environment: AiApiConfig["environment"] =
    envStr === "production" ? "production" : envStr === "test" ? "test" : "development";

  const fakeAiEnabled =
    process.env.FAKE_AI_PROVIDER === "true" ||
    process.env.FAKE_AI_PROVIDER === "1" ||
    environment === "test";

  return {
    serviceName: "kpss-ai-api",
    port: Number.isNaN(port) ? 3002 : port,
    environment,
    nvidiaApiKey: process.env.NVIDIA_NIM_API_KEY,
    nvidiaBaseUrl: process.env.NVIDIA_NIM_BASE_URL ?? "https://integrate.api.nvidia.com/v1",
    supabaseUrl: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    fakeAiEnabled,
    databaseUrl: process.env.AI_DATABASE_URL ?? process.env.TEST_AI_DATABASE_URL,
    serviceAuthCallersJson: process.env.AI_SERVICE_AUTH_CALLERS_JSON,
    serviceSecret: process.env.AI_SERVICE_SECRET,
  };
}
