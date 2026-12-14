/**
 * @fileoverview W12-H — Reference `gameCore.finalizeSession` client & durable pending journal
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-3/9, §4 "W12-H").
 *
 * Rules:
 *   - Serializes the finalize request body ONCE (version 1 + ordered evidence) and sends the byte-identical body
 *     on every retry.
 *   - Writes an entry to the finalize journal BEFORE sending, keeps it across transient failures while reporting
 *     `pending_confirmation`, and removes it ONLY on a terminal 2xx or 4xx response.
 *   - Retries on timeout, connection/transport error, or HTTP 5xx; stops immediately on 2xx or 4xx.
 */

import { createServiceAuthHeaders } from "@kpss/service-core";
import {
  isGameCoreFinalizeSessionFailure,
  isGameCoreFinalizeSessionResponse,
  type GameCoreFinalizeSessionFailure,
  type GameCoreFinalizeSessionRequest,
  type GameCoreFinalizeSessionResponse,
} from "../../../../packages/contracts/src/game-finalize-session.js";

export function finalizeCommandPath(sessionId: string): string {
  return `/v1/internal/game/sessions/${sessionId}/finalize`;
}

export interface FinalizeHttpResponse {
  status: number;
  body: unknown;
}

export type FinalizeTransport = (input: {
  url: string;
  headers: Record<string, string>;
  bodyText: string;
  attempt: number;
  signal: AbortSignal;
}) => Promise<FinalizeHttpResponse>;

export type FinalizeConfirmationState = "pending_confirmation" | "confirmed" | "rejected";

export interface FinalizeJournalEntry {
  readonly sessionId: string;
  readonly bodyText: string;
  readonly state: FinalizeConfirmationState;
  readonly attempts: number;
  readonly lastError?: string;
}

export class InMemoryFinalizeJournal {
  private readonly entries = new Map<string, FinalizeJournalEntry>();

  public upsert(entry: FinalizeJournalEntry): void {
    this.entries.set(entry.sessionId, { ...entry });
  }

  public remove(sessionId: string): void {
    this.entries.delete(sessionId);
  }

  public get(sessionId: string): FinalizeJournalEntry | undefined {
    const e = this.entries.get(sessionId);
    return e ? { ...e } : undefined;
  }

  public list(): FinalizeJournalEntry[] {
    return Array.from(this.entries.values()).map((e) => ({ ...e }));
  }

  public size(): number {
    return this.entries.size;
  }
}

export interface FinalizeStateEvent {
  readonly sessionId: string;
  readonly state: FinalizeConfirmationState;
  readonly attempt: number;
  readonly journalSize: number;
}

export interface FinalizeClientOptions {
  gameApiUrl: string;
  callerId: string;
  credential: string;
  maxAttempts?: number;
  timeoutMs?: number;
  backoffMs?: (attempt: number) => number;
  transport?: FinalizeTransport;
  journal?: InMemoryFinalizeJournal;
  onStateChange?: (event: FinalizeStateEvent) => void;
}

export type FinalizeClientResult =
  | {
      ok: true;
      state: "confirmed";
      status: number;
      response: GameCoreFinalizeSessionResponse;
      attempts: number;
      bodyText: string;
      bodyTextsSent: readonly string[];
    }
  | {
      ok: false;
      state: "rejected";
      terminal: true;
      status: number;
      failure?: GameCoreFinalizeSessionFailure;
      rawBody: unknown;
      attempts: number;
      bodyText: string;
      bodyTextsSent: readonly string[];
    }
  | {
      ok: false;
      state: "pending_confirmation";
      terminal: false;
      attempts: number;
      lastError: string;
      bodyText: string;
      bodyTextsSent: readonly string[];
    };

export const defaultFinalizeFetchTransport: FinalizeTransport = async (input) => {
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

function extractFinalizeFailure(body: unknown): GameCoreFinalizeSessionFailure | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const record = body as { error?: { failure?: unknown } };
  if (record.error && isGameCoreFinalizeSessionFailure(record.error.failure)) {
    return record.error.failure;
  }
  if (isGameCoreFinalizeSessionFailure(body)) {
    return body;
  }
  return undefined;
}

export function createFinalizeClient(options: FinalizeClientOptions) {
  const defaultMaxAttempts = Math.max(1, options.maxAttempts ?? 5);
  const timeoutMs = Math.max(50, options.timeoutMs ?? 5000);
  const backoffMs = options.backoffMs ?? ((attempt: number) => Math.min(250, 20 * 2 ** (attempt - 1)));
  const transport = options.transport ?? defaultFinalizeFetchTransport;
  const journal = options.journal ?? new InMemoryFinalizeJournal();
  const baseUrl = options.gameApiUrl.replace(/\/+$/, "");

  async function sendBody(
    sessionId: string,
    bodyText: string,
    overrideMaxAttempts?: number
  ): Promise<FinalizeClientResult> {
    const maxAttempts = Math.max(1, overrideMaxAttempts ?? defaultMaxAttempts);
    const bodyTextsSent: string[] = [];
    const url = `${baseUrl}${finalizeCommandPath(sessionId)}`;
    const headers = createServiceAuthHeaders(
      { callerId: options.callerId, credential: options.credential },
      { "Content-Type": "application/json" }
    );

    const existing = journal.get(sessionId);
    const priorAttempts = existing?.attempts ?? 0;

    journal.upsert({
      sessionId,
      bodyText,
      state: "pending_confirmation",
      attempts: priorAttempts,
    });
    options.onStateChange?.({
      sessionId,
      state: "pending_confirmation",
      attempt: priorAttempts,
      journalSize: journal.size(),
    });

    let lastError = "unknown error";

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const totalAttempts = priorAttempts + attempt;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new Error("Finalize request timed out")), timeoutMs);
      bodyTextsSent.push(bodyText);

      try {
        const res = await transport({
          url,
          headers,
          bodyText,
          attempt: totalAttempts,
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (res.status >= 200 && res.status < 300) {
          if (!isGameCoreFinalizeSessionResponse(res.body)) {
            throw new Error(`Finalize returned ${res.status} with invalid response shape`);
          }
          journal.remove(sessionId);
          options.onStateChange?.({
            sessionId,
            state: "confirmed",
            attempt: totalAttempts,
            journalSize: journal.size(),
          });
          return {
            ok: true,
            state: "confirmed",
            status: res.status,
            response: res.body,
            attempts: totalAttempts,
            bodyText,
            bodyTextsSent,
          };
        }

        if (res.status >= 400 && res.status < 500) {
          journal.remove(sessionId);
          options.onStateChange?.({
            sessionId,
            state: "rejected",
            attempt: totalAttempts,
            journalSize: journal.size(),
          });
          return {
            ok: false,
            state: "rejected",
            terminal: true,
            status: res.status,
            failure: extractFinalizeFailure(res.body),
            rawBody: res.body,
            attempts: totalAttempts,
            bodyText,
            bodyTextsSent,
          };
        }

        lastError = `HTTP ${res.status}`;
      } catch (err) {
        clearTimeout(timer);
        lastError = err instanceof Error ? err.message : String(err);
      }

      journal.upsert({
        sessionId,
        bodyText,
        state: "pending_confirmation",
        attempts: totalAttempts,
        lastError,
      });
      options.onStateChange?.({
        sessionId,
        state: "pending_confirmation",
        attempt: totalAttempts,
        journalSize: journal.size(),
      });

      if (attempt < maxAttempts) {
        await sleep(backoffMs(attempt));
      }
    }

    return {
      ok: false,
      state: "pending_confirmation",
      terminal: false,
      attempts: priorAttempts + maxAttempts,
      lastError,
      bodyText,
      bodyTextsSent,
    };
  }

  return {
    journal,

    async finalize(
      request: GameCoreFinalizeSessionRequest,
      opts?: { maxAttempts?: number }
    ): Promise<FinalizeClientResult> {
      const bodyText = JSON.stringify(request);
      return sendBody(request.sessionId, bodyText, opts?.maxAttempts);
    },

    /** Replays an existing pending journal entry using its exact persisted `bodyText`. */
    async retryJournalEntry(
      sessionId: string,
      opts?: { maxAttempts?: number }
    ): Promise<FinalizeClientResult> {
      const entry = journal.get(sessionId);
      if (!entry) {
        throw new Error(`No pending finalize journal entry for session '${sessionId}'`);
      }
      return sendBody(sessionId, entry.bodyText, opts?.maxAttempts);
    },
  };
}
