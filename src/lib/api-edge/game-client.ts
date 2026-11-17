/**
 * @fileoverview API Edge / Gateway Client adapter for Game API service.
 * Resilient proxy seam with bounded timeouts, request correlation, and graceful degradation.
 *
 * Request correlation accepts either a legacy `x-request-id` string (unchanged
 * behaviour) or an {@link EdgeCallContext} carrying full synchronous lineage
 * (`correlation_id` / `causation_id` / W3C `traceparent`) — see
 * `@/lib/observability` (Wave 0 / W0-C2).
 */

import {
  type GameMetaDto,
  type GameHealthResponse,
  type StartGameSessionRequest,
  type StartGameSessionResponse,
  type SubmitGameAnswerRequest,
  type SubmitGameAnswerResponse,
  type FinishGameSessionResponse,
  type GetGameSessionResponse,
} from "@kpss/contracts";
import {
  correlationHeadersFor,
  type EdgeCallContext,
  type RequestCorrelationInput,
} from "@/lib/observability";
import { currentRequestLineage } from "@/lib/observability/next-lineage";

export type { EdgeCallContext };

export interface GameClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
}

export interface GameAuthSessionResult {
  authenticated: boolean;
  error?: string;
}

/**
 * W11-G — the typed outcome of {@link GameServiceClient.finishSessionOutcome}. A `pending_confirmation` finish is never
 * a success: the caller must not report it as finished.
 */
export type FinishSessionOutcome =
  | { status: "finished"; data: FinishGameSessionResponse }
  | { status: "pending_confirmation"; retryable: true }
  | { status: "rejected"; httpStatus: number; code?: string };

/** Reads `error.failure.code` (finalization failure) or `error.code` from an error body; never throws. */
async function readFailureCode(res: Response): Promise<string | undefined> {
  try {
    const body = (await res.json()) as { error?: { code?: unknown; failure?: { code?: unknown } } };
    const failureCode = body?.error?.failure?.code;
    if (typeof failureCode === "string" && failureCode.length > 0) return failureCode;
    const code = body?.error?.code;
    return typeof code === "string" && code.length > 0 ? code : undefined;
  } catch {
    return undefined;
  }
}

export class GameServiceClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options?: GameClientOptions) {
    this.baseUrl = options?.baseUrl ?? process.env.GAME_API_BASE_URL ?? "http://localhost:3001";
    this.timeoutMs = options?.timeoutMs ?? 2500;
  }

  /**
   * Fetches Game API metadata with failure isolation.
   * If service is offline, returns null.
   */
  public async getMeta(correlation?: RequestCorrelationInput): Promise<GameMetaDto | null> {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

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
  public async checkLive(correlation?: RequestCorrelationInput): Promise<GameHealthResponse | null> {
    try {
      const headers: Record<string, string> = {};
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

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
    correlation?: RequestCorrelationInput
  ): Promise<GameAuthSessionResult> {
    if (!token || typeof token !== "string" || token.trim().length === 0) {
      return { authenticated: false, error: "Missing authentication token" };
    }

    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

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
   * Starts a new game session on the standalone Game API.
   * Server derives user identity from Bearer token sub.
   */
  public async startSession(
    token: string,
    request: StartGameSessionRequest,
    correlation?: RequestCorrelationInput
  ): Promise<StartGameSessionResponse | null> {
    if (!token) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/sessions`, {
        method: "POST",
        headers,
        body: JSON.stringify(request),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as StartGameSessionResponse;
    } catch {
      return null;
    }
  }

  /**
   * Submits an answer for a specific question in a session.
   */
  public async submitAnswer(
    token: string,
    sessionId: string,
    request: SubmitGameAnswerRequest,
    correlation?: RequestCorrelationInput
  ): Promise<SubmitGameAnswerResponse | null> {
    if (!token || !sessionId) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/sessions/${encodeURIComponent(sessionId)}/answers`, {
        method: "POST",
        headers,
        body: JSON.stringify(request),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as SubmitGameAnswerResponse;
    } catch {
      return null;
    }
  }

  /**
   * Finishes a game session and returns the frozen result.
   */
  public async finishSession(
    token: string,
    sessionId: string,
    correlation?: RequestCorrelationInput
  ): Promise<FinishGameSessionResponse | null> {
    if (!token || !sessionId) return null;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/sessions/${encodeURIComponent(sessionId)}/finish`, {
        method: "POST",
        headers,
        body: JSON.stringify({}),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as FinishGameSessionResponse;
    } catch {
      return null;
    }
  }

  /**
   * W11-G (D-W11-13, §FTA41) — finishes a game session and reports a TYPED outcome instead of collapsing every
   * failure to `null`:
   *  - HTTP 200 → `{ status: "finished", data }`;
   *  - timeout, connection error, unreadable 2xx body or HTTP 5xx → `{ status: "pending_confirmation", retryable: true }`
   *    (the finish may or may not have committed; the user `/finish` is idempotent, so a retry is safe);
   *  - HTTP 4xx (incl. 409) → `{ status: "rejected", httpStatus, code? }`, `code` being the finalization failure code
   *    (`error.failure.code`) when the service sent one, else the generic `error.code`.
   *
   * Caller-less by design: `finishSession` and `src/app/(app)/oyun/actions.ts` are unchanged; wiring the action and UI
   * to this method is `W11-OWN-9`.
   */
  public async finishSessionOutcome(
    token: string,
    sessionId: string,
    correlation?: RequestCorrelationInput
  ): Promise<FinishSessionOutcome> {
    if (!token || !sessionId) {
      return { status: "rejected", httpStatus: 401 };
    }

    let res: Response;
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      res = await fetch(`${this.baseUrl}/v1/sessions/${encodeURIComponent(sessionId)}/finish`, {
        method: "POST",
        headers,
        body: JSON.stringify({}),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
    } catch {
      return { status: "pending_confirmation", retryable: true };
    }

    if (res.status >= 500) {
      return { status: "pending_confirmation", retryable: true };
    }
    if (res.status >= 400) {
      const code = await readFailureCode(res);
      return code === undefined
        ? { status: "rejected", httpStatus: res.status }
        : { status: "rejected", httpStatus: res.status, code };
    }
    if (res.status !== 200) {
      return { status: "pending_confirmation", retryable: true };
    }
    try {
      return { status: "finished", data: (await res.json()) as FinishGameSessionResponse };
    } catch {
      return { status: "pending_confirmation", retryable: true };
    }
  }

  /**
   * Retrieves session status and progress.
   */
  public async getSession(
    token: string,
    sessionId: string,
    correlation?: RequestCorrelationInput
  ): Promise<GetGameSessionResponse | null> {
    if (!token || !sessionId) return null;

    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token.trim()}`,
      };
      Object.assign(headers, correlationHeadersFor(correlation ?? { lineage: await currentRequestLineage() }));

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(`${this.baseUrl}/v1/sessions/${encodeURIComponent(sessionId)}`, {
        method: "GET",
        headers,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (!res.ok) return null;
      return (await res.json()) as GetGameSessionResponse;
    } catch {
      return null;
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
