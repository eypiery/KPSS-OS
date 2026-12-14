/**
 * @fileoverview W12-H unit tests — Reference `reserve-client-ref` retry, identical `reserveRequestId`, and terminal stop
 * (WAVE12_EXECUTION_BRIEF §4 "W12-H"). Transport-free; no database required.
 */

import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import {
  InMemoryReserveJournal,
  createReserveClient,
  type ReserveTransport,
} from "../reserve-client-ref.js";
import type { GameCoreReserveRealtimeSessionRequest } from "../../../../../packages/contracts/src/game-reserve-realtime-session.js";

function sampleReserveRequest(reserveRequestId = randomUUID()): GameCoreReserveRealtimeSessionRequest {
  return {
    reserveRequestId,
    mode: "hizli-tur",
    scope: { mode: "karisik" },
  };
}

function validReserveResponse(sessionId = randomUUID()) {
  return {
    sessionId,
    expiresAt: "2026-11-20T12:30:00.000Z",
    mode: "hizli-tur",
    scope: { mode: "karisik" },
    scopeLabel: "Karışık Soru Turu",
    items: [
      {
        itemId: "item-1",
        questionId: "q-1",
        subjectSlug: "tarih",
        subjectLabel: "Tarih",
        topicSlug: "tbmm",
        topicTitle: "I. TBMM",
        sectionTitle: "Yasama",
        prompt: "Soru 1",
        options: ["A", "B", "C", "D"],
        shape: "metin",
        timeLimitMs: 15000,
        href: "/notlar/tarih/tbmm",
        serverAnswerKey: { correctIndex: 0 },
      },
    ],
  };
}

describe("W12-H reference reserve client", () => {
  it("retries on connection error/timeout/5xx with identical reserveRequestId and body, and stops on 200/201", async () => {
    const req = sampleReserveRequest();
    const sessionId = randomUUID();
    const journal = new InMemoryReserveJournal();

    const transport: ReserveTransport = async ({ attempt }) => {
      if (attempt === 1) throw new Error("socket hang up");
      if (attempt === 2) return { status: 500, body: { error: "server error" } };
      return { status: 200, body: validReserveResponse(sessionId) };
    };

    const client = createReserveClient({
      gameApiUrl: "http://127.0.0.1:9999",
      callerId: "realtime-game",
      credential: "test-secret",
      maxAttempts: 4,
      backoffMs: () => 0,
      transport,
      journal,
    });

    const res = await client.reserve("user-jwt", req);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.status).toBe(200);
    expect(res.attempts).toBe(3);
    expect(res.response.sessionId).toBe(sessionId);
    expect(res.bodyTextsSent).toHaveLength(3);
    expect(new Set(res.bodyTextsSent).size).toBe(1);
    expect(JSON.parse(res.bodyTextsSent[0]!).reserveRequestId).toBe(req.reserveRequestId);
    expect(journal.list()).toHaveLength(0);
  });

  it("stops immediately without retrying on 4xx (409 RESERVE_CONFLICT / 401)", async () => {
    const req = sampleReserveRequest();
    const journal = new InMemoryReserveJournal();
    let calls = 0;

    const transport: ReserveTransport = async () => {
      calls += 1;
      return {
        status: 409,
        body: {
          success: false,
          error: {
            code: "CONFLICT",
            message: "conflict",
            failure: { code: "RESERVE_CONFLICT", message: "conflict" },
          },
        },
      };
    };

    const client = createReserveClient({
      gameApiUrl: "http://127.0.0.1:9999",
      callerId: "realtime-game",
      credential: "test-secret",
      maxAttempts: 5,
      backoffMs: () => 0,
      transport,
      journal,
    });

    const res = await client.reserve("user-jwt", req);
    expect(res.ok).toBe(false);
    expect(calls).toBe(1);
    if (res.ok || !res.terminal) return;
    expect(res.status).toBe(409);
    expect(res.failure).toEqual({ code: "RESERVE_CONFLICT", message: "conflict" });
    expect(journal.list()).toHaveLength(0);
  });

  it("retains journal entry as unconfirmed when all retryable attempts fail", async () => {
    const req = sampleReserveRequest();
    const journal = new InMemoryReserveJournal();

    const transport: ReserveTransport = async () => {
      throw new Error("ECONNREFUSED");
    };

    const client = createReserveClient({
      gameApiUrl: "http://127.0.0.1:9999",
      callerId: "realtime-game",
      credential: "test-secret",
      maxAttempts: 2,
      backoffMs: () => 0,
      transport,
      journal,
    });

    const res = await client.reserve("user-jwt", req);
    expect(res.ok).toBe(false);
    if (res.ok) throw new Error("Expected reserve failure");
    expect(res.terminal).toBe(false);
    expect(res.attempts).toBe(2);
    expect(journal.get(req.reserveRequestId)?.status).toBe("unconfirmed");
  });
});
