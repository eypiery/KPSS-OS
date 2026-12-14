/**
 * @fileoverview W12-H unit tests — Reference `finalize-client-ref` retry, terminal stop, and journal behavior
 * (WAVE12_EXECUTION_BRIEF §4 "W12-H"). Transport-free; no database required.
 */

import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import {
  InMemoryFinalizeJournal,
  createFinalizeClient,
  type FinalizeStateEvent,
  type FinalizeTransport,
} from "../finalize-client-ref.js";
import type { GameCoreFinalizeSessionRequest } from "../../../../../packages/contracts/src/game-finalize-session.js";

function sampleFinalizeRequest(sessionId = randomUUID()): GameCoreFinalizeSessionRequest {
  return {
    sessionId,
    finalizationVersion: 1,
    source: "realtime-game",
    evidence: {
      answers: [
        { itemId: "item-1", selectedIndex: 0, elapsedMs: 1100 },
        { itemId: "item-2", selectedIndex: 1, elapsedMs: 900 },
      ],
    },
    requestedAt: "2026-11-20T12:00:00.000Z",
  };
}

function validResponseBody(sessionId: string, status: "COMMITTED" | "ALREADY_COMMITTED") {
  return {
    sessionId,
    finalizationVersion: 1,
    status,
    evidenceDigest: "a".repeat(64),
    result: {
      sessionId,
      userId: "7e000000-0000-4000-8000-000000000001",
      mode: "hizli-tur",
      scope: { mode: "karisik" },
      correctCount: 1,
      wrongCount: 1,
      accuracy: 50,
      bestCombo: 1,
      basePoints: 100,
      comboPoints: 0,
      perfectBonus: 0,
      totalScore: 100,
      isPerfect: false,
      durationMs: 2000,
      createdAt: "2026-11-20T12:00:01.000Z",
    },
  };
}

describe("W12-H reference finalize client", () => {
  it("retries on connection error, timeout, and 5xx with byte-identical body until 200 COMMITTED; clears journal", async () => {
    const req = sampleFinalizeRequest();
    const journal = new InMemoryFinalizeJournal();
    const events: FinalizeStateEvent[] = [];

    const transport: FinalizeTransport = async ({ attempt }) => {
      if (attempt === 1) throw new Error("ECONNRESET");
      if (attempt === 2) throw new Error("AbortError: timeout");
      if (attempt === 3) return { status: 503, body: { error: "unavailable" } };
      return { status: 200, body: validResponseBody(req.sessionId, "COMMITTED") };
    };

    const client = createFinalizeClient({
      gameApiUrl: "http://127.0.0.1:9999",
      callerId: "realtime-game",
      credential: "test-secret",
      maxAttempts: 5,
      backoffMs: () => 0,
      transport,
      journal,
      onStateChange: (e) => events.push(e),
    });

    const res = await client.finalize(req);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.attempts).toBe(4);
    expect(res.response.status).toBe("COMMITTED");
    expect(res.bodyTextsSent).toHaveLength(4);
    expect(new Set(res.bodyTextsSent).size).toBe(1);
    expect(journal.size()).toBe(0);
    expect(events.some((e) => e.state === "pending_confirmation")).toBe(true);
    expect(events[events.length - 1]?.state).toBe("confirmed");
  });

  it("stops immediately (no retry) on 4xx terminal error such as 409 FINALIZATION_CONFLICT", async () => {
    const req = sampleFinalizeRequest();
    const journal = new InMemoryFinalizeJournal();
    let calls = 0;

    const transport: FinalizeTransport = async () => {
      calls += 1;
      return {
        status: 409,
        body: {
          success: false,
          error: {
            code: "CONFLICT",
            message: "conflict",
            failure: { code: "FINALIZATION_CONFLICT", message: "conflict", storedVersion: 1 },
          },
        },
      };
    };

    const client = createFinalizeClient({
      gameApiUrl: "http://127.0.0.1:9999",
      callerId: "realtime-game",
      credential: "test-secret",
      maxAttempts: 5,
      backoffMs: () => 0,
      transport,
      journal,
    });

    const res = await client.finalize(req);
    expect(res.ok).toBe(false);
    expect(res.state).toBe("rejected");
    expect(calls).toBe(1);
    if (res.ok || !res.terminal) return;
    expect(res.status).toBe(409);
    expect(res.failure).toEqual({ code: "FINALIZATION_CONFLICT", message: "conflict", storedVersion: 1 });
    expect(journal.size()).toBe(0);
  });

  it("retains journal entry across K failures as pending_confirmation, then clears on K+1 retryJournalEntry", async () => {
    const req = sampleFinalizeRequest();
    const journal = new InMemoryFinalizeJournal();
    let totalCalls = 0;
    const K = 3;

    const transport: FinalizeTransport = async () => {
      totalCalls += 1;
      if (totalCalls <= K) {
        return { status: 502, body: { error: "bad gateway" } };
      }
      return { status: 200, body: validResponseBody(req.sessionId, "COMMITTED") };
    };

    const client = createFinalizeClient({
      gameApiUrl: "http://127.0.0.1:9999",
      callerId: "realtime-game",
      credential: "test-secret",
      maxAttempts: K,
      backoffMs: () => 0,
      transport,
      journal,
    });

    const pending = await client.finalize(req);
    expect(pending.ok).toBe(false);
    if (pending.ok) throw new Error("Expected pending_confirmation");
    expect(pending.state).toBe("pending_confirmation");
    expect(pending.terminal).toBe(false);
    expect(journal.size()).toBe(1);
    expect(journal.get(req.sessionId)?.state).toBe("pending_confirmation");

    const confirmed = await client.retryJournalEntry(req.sessionId, { maxAttempts: 2 });
    expect(confirmed.ok).toBe(true);
    expect(confirmed.state).toBe("confirmed");
    expect(confirmed.attempts).toBe(K + 1);
    expect(confirmed.bodyText).toBe(pending.bodyText);
    expect(journal.size()).toBe(0);
  });
});
