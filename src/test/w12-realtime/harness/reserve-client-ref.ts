/**
 * @fileoverview W12-H — Reference `gameCore.reserveRealtimeSession` client
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-5, §4 "W12-H").
 *
 * Rules:
 *   - Serializes the request body ONCE (including `reserveRequestId`) and sends the byte-identical body on every retry.
 *   - Retries ONLY on timeout, connection/transport error, or HTTP 5xx.
 *   - Stops immediately on 2xx (201/200) or 4xx (400/401/403/409).
 *   - Keeps a journal entry until a terminal 2xx or 4xx outcome.
 */

import { createServiceAuthHeaders } from "@kpss/service-core";
import {
  isGameCoreReserveRealtimeSessionFailure,
  isGameCoreReserveRealtimeSessionResponse,
  type GameCoreReserveRealtimeSessionFailure,
  type GameCoreReserveRealtimeSessionRequest,
  type GameCoreReserveRealtimeSessionResponse,
} from "../../../../packages/contracts/src/game-reserve-realtime-session.js";

export const RESERVE_COMMAND_PATH = "/v1/internal/game/realtime-sessions" as const;

export interface ReserveHttpResponse {
  status: number;
  body: unknown;
}

export type ReserveTransport = (input: {
  url: string;
  headers: Record<string, string>;
  bodyText: string;
  attempt: number;
  signal: AbortSignal;
}) => Promise<ReserveHttpResponse>;

export interface ReserveJournalEntry {
  readonly reserveRequestId: string;
  readonly bodyText: string;
  readonly status: "pending" | "confirmed" | "rejected" | "unconfirmed";
  readonly attempts: number;
  readonly lastError?: string;
}

export class InMemoryReserveJournal {
  private readonly entries = new Map<string, ReserveJournalEntry>();

  public upsert(entry: ReserveJournalEntry): void {
    this.entries.set(entry.reserveRequestId, { ...entry });
  }

  public remove(reserveRequestId: string): void {
    this.entries.delete(reserveRequestId);
  }

  public get(reserveRequestId: string): ReserveJournalEntry | undefined {
    const e = this.entries.get(reserveRequestId);
    return e ? { ...e } : undefined;
  }

  public list(): ReserveJournalEntry[] {
    return Array.from(this.entries.values()).map((e) => ({ ...e }));
  }
}

export interface ReserveClientOptions {
  gameApiUrl: string;
  callerId: string;
  credential: string;
  maxAttempts?: number;
  timeoutMs?: number;
  backoffMs?: (attempt: number) => number;
  transport?: ReserveTransport;
  journal?: InMemoryReserveJournal;
}

export type ReserveClientResult =
  | {
      ok: true;
      status: number;
      response: GameCoreReserveRealtimeSessionResponse;
      attempts: number;
      bodyText: string;
      bodyTextsSent: readonly string[];
    }
  | {
      ok: false;
      terminal: true;
      status: number;
      failure?: GameCoreReserveRealtimeSessionFailure;
      rawBody: unknown;
      attempts: number;
      bodyText: string;
      bodyTextsSent: readonly string[];
    }
  | {
      ok: false;
      terminal: false;
      attempts: number;
      lastError: string;
      bodyText: string;
      bodyTextsSent: readonly string[];
    };

export const defaultReserveFetchTransport: ReserveTransport = async (input) => {
  const res = await fetch(input.url, {
    method: "POST",
    headers: input.headers,
    body: input.bodyText,
    signal: input.signal,
  });
  let body: unknown = null;
  const text = await res.text();
  if (text.length > 0) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = { rawText: text };
    }
  }
  return { status: res.status, body };
};

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractReserveFailure(body: unknown): GameCoreReserveRealtimeSessionFailure | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const record = body as { error?: { failure?: unknown } };
  if (record.error && isGameCoreReserveRealtimeSessionFailure(record.error.failure)) {
    return record.error.failure;
  }
  if (isGameCoreReserveRealtimeSessionFailure(body)) {
    return body;
  }
  return undefined;
}

export function createReserveClient(options: ReserveClientOptions) {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 5);
  const timeoutMs = Math.max(50, options.timeoutMs ?? 5000);
  const backoffMs = options.backoffMs ?? ((attempt: number) => Math.min(250, 20 * 2 ** (attempt - 1)));
  const transport = options.transport ?? defaultReserveFetchTransport;
  const journal = options.journal ?? new InMemoryReserveJournal();
  const baseUrl = options.gameApiUrl.replace(/\/+$/, "");

  return {
    journal,

    async reserve(
      userBearerToken: string,
      request: GameCoreReserveRealtimeSessionRequest
    ): Promise<ReserveClientResult> {
      const bodyText = JSON.stringify(request);
      const bodyTextsSent: string[] = [];
      const url = `${baseUrl}${RESERVE_COMMAND_PATH}`;
      const headers = createServiceAuthHeaders(
        { callerId: options.callerId, credential: options.credential },
        {
          "Content-Type": "application/json",
          Authorization: `Bearer ${userBearerToken}`,
        }
      );

      journal.upsert({
        reserveRequestId: request.reserveRequestId,
        bodyText,
        status: "pending",
        attempts: 0,
      });

      let lastError = "unknown error";

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(new Error("Reserve request timed out")), timeoutMs);
        bodyTextsSent.push(bodyText);

        try {
          const res = await transport({
            url,
            headers,
            bodyText,
            attempt,
            signal: controller.signal,
          });
          clearTimeout(timer);

          if (res.status >= 200 && res.status < 300) {
            if (!isGameCoreReserveRealtimeSessionResponse(res.body)) {
              throw new Error(`Reserve returned ${res.status} with invalid projection shape`);
            }
            journal.remove(request.reserveRequestId);
            return {
              ok: true,
              status: res.status,
              response: res.body,
              attempts: attempt,
              bodyText,
              bodyTextsSent,
            };
          }

          if (res.status >= 400 && res.status < 500) {
            journal.remove(request.reserveRequestId);
            return {
              ok: false,
              terminal: true,
              status: res.status,
              failure: extractReserveFailure(res.body),
              rawBody: res.body,
              attempts: attempt,
              bodyText,
              bodyTextsSent,
            };
          }

          // 5xx or unexpected status: retryable
          lastError = `HTTP ${res.status}`;
        } catch (err) {
          clearTimeout(timer);
          lastError = err instanceof Error ? err.message : String(err);
        }

        journal.upsert({
          reserveRequestId: request.reserveRequestId,
          bodyText,
          status: attempt < maxAttempts ? "pending" : "unconfirmed",
          attempts: attempt,
          lastError,
        });

        if (attempt < maxAttempts) {
          await sleep(backoffMs(attempt));
        }
      }

      return {
        ok: false,
        terminal: false,
        attempts: maxAttempts,
        lastError,
        bodyText,
        bodyTextsSent,
      };
    },
  };
}
