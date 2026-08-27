/**
 * @fileoverview API Edge / Gateway Client adapter for Game API service.
 * Resilient proxy seam with bounded timeouts, request correlation, and graceful degradation.
 */

import {
  type GameMetaDto,
  type GameHealthResponse,
  HEADER_REQUEST_ID,
} from "@kpss/contracts";

export interface GameClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
}

export interface GameAuthSessionResult {
  authenticated: boolean;
  error?: string;
}

export class GameServiceClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options?: GameClientOptions) {
    this.baseUrl = options?.baseUrl ?? process.env.GAME_API_BASE_URL ?? "http://localhost:3001";
    this.timeoutMs = options?.timeoutMs ?? 2000;
  }

  /**
   * Fetches Game API metadata with failure isolation.
   * If service is offline, returns null.
   */
  public async getMeta(requestId?: string): Promise<GameMetaDto | null> {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (requestId) {
        headers[HEADER_REQUEST_ID] = requestId;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/meta`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) {
        return null;
      }

      return (await res.json()) as GameMetaDto;
    } catch {
      // Failure isolation: Game API offline does not crash caller
      return null;
    }
  }

  /**
   * Checks liveness of Game API service.
   */
  public async checkLive(requestId?: string): Promise<GameHealthResponse | null> {
    try {
      const headers: Record<string, string> = {};
      if (requestId) {
        headers[HEADER_REQUEST_ID] = requestId;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/health/live`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) {
        return null;
      }

      return (await res.json()) as GameHealthResponse;
    } catch {
      return null;
    }
  }

  /**
   * Proves user authentication against Game API protected session endpoint.
   * Forwards Bearer token securely from edge server-side.
   */
  public async getAuthSession(
    token: string,
    requestId?: string
  ): Promise<GameAuthSessionResult> {
    if (!token || typeof token !== "string" || token.trim().length === 0) {
      return { authenticated: false, error: "Missing authentication token" };
    }

    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token.trim()}`,
      };
      if (requestId) {
        headers[HEADER_REQUEST_ID] = requestId;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/auth/session`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) {
        return {
          authenticated: false,
          error: `Game API rejected token with HTTP ${res.status}`,
        };
      }

      const body = (await res.json()) as { authenticated?: boolean };
      return {
        authenticated: Boolean(body.authenticated),
      };
    } catch (err) {
      return {
        authenticated: false,
        error: err instanceof Error ? err.message : "Game API service unreachable",
      };
    }
  }

  /**
   * Safe execution wrapper: if Game API is unreachable, falls back to fallback value
   * without cascading error into Core/Study workflows.
   */
  public async executeSafe<T>(
    operation: () => Promise<T>,
    fallbackValue: T
  ): Promise<T> {
    try {
      return await operation();
    } catch {
      return fallbackValue;
    }
  }
}

export const gameServiceClient = new GameServiceClient();
