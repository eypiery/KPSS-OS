/**
 * @fileoverview W12-H live-PG17 test 4 — Pending confirmation & journal durability across K transient failures
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-9/13, §4 "W12-H" test 4).
 *
 *   W12_LIVE_PG_REQUIRED=1 W12_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run src/test/w12-realtime/harness/__tests__/pending-confirmation.live-pg.test.ts
 */

import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  W12_LIVE_PG_REQUIRED,
  createGameScratchDatabase,
  type GameScratchDatabase,
} from "../../../../../services/game-api/src/__tests__/support/w12-live-pg.js";
import { buildFinalizeRequest } from "../../model/evidence.js";
import { launchStack, type LaunchedStack } from "../launch-stack.js";
import { createReserveClient } from "../reserve-client-ref.js";
import {
  InMemoryFinalizeJournal,
  createFinalizeClient,
  defaultFinalizeFetchTransport,
  type FinalizeTransport,
} from "../finalize-client-ref.js";
import { recordHarnessTestResult } from "../report.js";

describe.skipIf(!W12_LIVE_PG_REQUIRED)("W12-H pending confirmation & journal — live PostgreSQL 17", () => {
  let db: GameScratchDatabase;
  let stack: LaunchedStack;

  beforeAll(async () => {
    db = await createGameScratchDatabase("w12h_pend");
    stack = await launchStack({ db });
  }, 60_000);

  afterAll(async () => {
    await stack?.stop();
    if (db) await db.drop();
  });

  async function dbCounts(sessionId: string) {
    const [row] = await db.sql<Array<{ f: number; r: number; o: number }>>`
      SELECT
        (SELECT COUNT(*)::int FROM game_session_finalizations WHERE session_id = ${sessionId}) AS f,
        (SELECT COUNT(*)::int FROM game_results WHERE session_id = ${sessionId}) AS r,
        (SELECT COUNT(*)::int FROM game_outbox WHERE aggregate_id = ${sessionId}) AS o
    `;
    return row!;
  }

  it("(4) first K attempts fail -> reports pending_confirmation & keeps journal; attempt K+1 commits & clears journal; no second effect", async () => {
    try {
      const userSub = randomUUID();
      const token = await stack.mint(userSub);
      const reserveClient = createReserveClient({
        gameApiUrl: stack.gameApiUrl,
        callerId: stack.serviceAuth.callerId,
        credential: stack.serviceAuth.credential,
      });

      const reserved = await reserveClient.reserve(token, {
        reserveRequestId: randomUUID(),
        mode: "hizli-tur",
        scope: { mode: "karisik" },
      });
      expect(reserved.ok).toBe(true);
      if (!reserved.ok) throw new Error("reserve failed");

      const sessionId = reserved.response.sessionId;
      const K = 3;
      let calls = 0;
      const failingThenHealthyTransport: FinalizeTransport = async (input) => {
        calls += 1;
        if (calls === 1) throw new Error("Injected ECONNREFUSED");
        if (calls === 2) throw new Error("Injected request timeout");
        if (calls === 3) return { status: 503, body: { error: "Service temporarily unavailable" } };
        return defaultFinalizeFetchTransport(input);
      };

      const journal = new InMemoryFinalizeJournal();
      const finalizeClient = createFinalizeClient({
        gameApiUrl: stack.gameApiUrl,
        callerId: stack.serviceAuth.callerId,
        credential: stack.serviceAuth.credential,
        maxAttempts: K,
        backoffMs: () => 0,
        transport: failingThenHealthyTransport,
        journal,
      });

      const req = buildFinalizeRequest(
        sessionId,
        {
          answers: reserved.response.items.slice(0, 2).map((item) => ({
            itemId: item.itemId,
            selectedIndex: item.serverAnswerKey.correctIndex,
            elapsedMs: 850,
          })),
        },
        "2026-11-20T12:15:00.000Z"
      );

      // Phase 1: first K attempts fail -> client reports pending_confirmation and retains journal entry.
      const firstPass = await finalizeClient.finalize(req);
      expect(firstPass.ok).toBe(false);
      if (firstPass.ok) throw new Error("Expected pending_confirmation");
      expect(firstPass.state).toBe("pending_confirmation");
      expect(firstPass.terminal).toBe(false);
      expect(firstPass.attempts).toBe(K);
      expect(journal.size()).toBe(1);
      expect(journal.get(sessionId)?.state).toBe("pending_confirmation");
      expect(await dbCounts(sessionId)).toEqual({ f: 0, r: 0, o: 0 });

      // Phase 2: attempt K+1 succeeds -> commits, clears journal, no second effect on subsequent replay.
      const secondPass = await finalizeClient.retryJournalEntry(sessionId, { maxAttempts: 2 });
      expect(secondPass.ok).toBe(true);
      if (!secondPass.ok) throw new Error("retryJournalEntry failed");
      expect(secondPass.state).toBe("confirmed");
      expect(secondPass.attempts).toBe(K + 1);
      expect(secondPass.response.status).toBe("COMMITTED");
      expect(secondPass.bodyText).toBe(firstPass.bodyText);
      expect(journal.size()).toBe(0);
      expect(await dbCounts(sessionId)).toEqual({ f: 1, r: 1, o: 1 });

      const replay = await finalizeClient.finalize(req);
      expect(replay.ok).toBe(true);
      if (!replay.ok) throw new Error("replay failed");
      expect(replay.response.status).toBe("ALREADY_COMMITTED");
      expect(await dbCounts(sessionId)).toEqual({ f: 1, r: 1, o: 1 });

      recordHarnessTestResult(
        "pending-confirmation",
        { status: "PASS", counts: { failedAttempts: K, totalAttemptsToCommit: K + 1, resultRows: 1, outboxRows: 1 } },
        db.serverVersion
      );
    } catch (err) {
      recordHarnessTestResult(
        "pending-confirmation",
        { status: "FAIL", failure: err instanceof Error ? err.message : String(err) },
        db?.serverVersion
      );
      throw err;
    }
  });
});
