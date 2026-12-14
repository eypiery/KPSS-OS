/**
 * @fileoverview W12-H live-PG17 tests 3 & 8 — Two owners after rebind (`FINALIZATION_CONFLICT`) and
 * lost reserve response idempotency (WAVE12_EXECUTION_BRIEF §2 D-W12-3/5/13, §4 "W12-H" tests 3, 8).
 *
 *   W12_LIVE_PG_REQUIRED=1 W12_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run src/test/w12-realtime/harness/__tests__/owner-race.live-pg.test.ts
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
import {
  createReserveClient,
  defaultReserveFetchTransport,
  type ReserveTransport,
} from "../reserve-client-ref.js";
import { createFinalizeClient } from "../finalize-client-ref.js";
import { recordHarnessTestResult, type W12HTestId } from "../report.js";

describe.skipIf(!W12_LIVE_PG_REQUIRED)("W12-H owner race & lost reserve response — live PostgreSQL 17", () => {
  let db: GameScratchDatabase;
  let stack: LaunchedStack;

  beforeAll(async () => {
    db = await createGameScratchDatabase("w12h_race");
    stack = await launchStack({ db });
  }, 60_000);

  afterAll(async () => {
    await stack?.stop();
    if (db) await db.drop();
  });

  async function runReported(
    testId: W12HTestId,
    fn: () => Promise<Record<string, number>>
  ): Promise<void> {
    try {
      const counts = await fn();
      recordHarnessTestResult(testId, { status: "PASS", counts }, db.serverVersion);
    } catch (err) {
      recordHarnessTestResult(
        testId,
        { status: "FAIL", failure: err instanceof Error ? err.message : String(err) },
        db?.serverVersion
      );
      throw err;
    }
  }

  it("(3) two owners after simulated rebind send different evidence -> 1 committed, 2nd gets 409 FINALIZATION_CONFLICT", async () => {
    await runReported("two-owners-rebind-conflict", async () => {
      const userSub = randomUUID();
      const token = await stack.mint(userSub);
      const reserveClient = createReserveClient({
        gameApiUrl: stack.gameApiUrl,
        callerId: stack.serviceAuth.callerId,
        credential: stack.serviceAuth.credential,
      });
      const ownerA = createFinalizeClient({
        gameApiUrl: stack.gameApiUrl,
        callerId: stack.serviceAuth.callerId,
        credential: stack.serviceAuth.credential,
      });
      const ownerB = createFinalizeClient({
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

      const item0 = reserved.response.items[0]!;
      const item1 = reserved.response.items[1]!;

      const reqA = buildFinalizeRequest(
        reserved.response.sessionId,
        {
          answers: [
            { itemId: item0.itemId, selectedIndex: item0.serverAnswerKey.correctIndex, elapsedMs: 700 },
          ],
        },
        "2026-11-20T12:10:00.000Z"
      );
      const reqB = buildFinalizeRequest(
        reserved.response.sessionId,
        {
          answers: [
            { itemId: item0.itemId, selectedIndex: item0.serverAnswerKey.correctIndex, elapsedMs: 700 },
            { itemId: item1.itemId, selectedIndex: item1.serverAnswerKey.correctIndex, elapsedMs: 800 },
          ],
        },
        "2026-11-20T12:10:01.000Z"
      );

      const [resA, resB] = await Promise.all([ownerA.finalize(reqA), ownerB.finalize(reqB)]);
      const outcomes = [resA, resB];
      const committed = outcomes.filter((o) => o.ok);
      const conflicted = outcomes.filter((o) => !o.ok);

      expect(committed).toHaveLength(1);
      expect(conflicted).toHaveLength(1);

      const winner = committed[0]!;
      const loser = conflicted[0]!;
      expect(winner.ok && winner.response.status).toBe("COMMITTED");
      expect(!loser.ok && loser.terminal).toBe(true);
      if (!loser.ok && loser.terminal) {
        expect(loser.status).toBe(409);
        expect(loser.failure).toMatchObject({ code: "FINALIZATION_CONFLICT", storedVersion: 1 });
      }

      const [counts] = await db.sql<Array<{ f: number; r: number; o: number }>>`
        SELECT
          (SELECT COUNT(*)::int FROM game_session_finalizations WHERE session_id = ${reserved.response.sessionId}) AS f,
          (SELECT COUNT(*)::int FROM game_results WHERE session_id = ${reserved.response.sessionId}) AS r,
          (SELECT COUNT(*)::int FROM game_outbox WHERE aggregate_id = ${reserved.response.sessionId}) AS o
      `;
      expect(counts).toEqual({ f: 1, r: 1, o: 1 });

      return { committed: 1, conflicts: 1, resultRows: 1, outboxRows: 1 };
    });
  });

  it("(8) lost reserve response after server committed -> retry returns same sessionId; 1 game_sessions row", async () => {
    await runReported("lost-reserve-response-idempotent", async () => {
      const userSub = randomUUID();
      const token = await stack.mint(userSub);
      const reserveRequestId = randomUUID();

      let droppedFirst = false;
      const dropFirstTransport: ReserveTransport = async (input) => {
        const real = await defaultReserveFetchTransport(input);
        if (!droppedFirst && real.status === 201) {
          droppedFirst = true;
          throw new Error("Injected transport drop after server committed 201");
        }
        return real;
      };

      const reserveClient = createReserveClient({
        gameApiUrl: stack.gameApiUrl,
        callerId: stack.serviceAuth.callerId,
        credential: stack.serviceAuth.credential,
        maxAttempts: 3,
        backoffMs: () => 0,
        transport: dropFirstTransport,
      });

      const res = await reserveClient.reserve(token, {
        reserveRequestId,
        mode: "hizli-tur",
        scope: { mode: "karisik" },
      });

      expect(droppedFirst).toBe(true);
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error("reserve retry failed");

      expect(res.attempts).toBe(2);
      expect(res.status).toBe(200);
      expect(new Set(res.bodyTextsSent).size).toBe(1);

      const rows = await db.sql<Array<{ id: string; authority: string; reserve_request_id: string }>>`
        SELECT id, authority, reserve_request_id
        FROM game_sessions
        WHERE user_id = ${userSub} AND reserve_request_id = ${reserveRequestId}
      `;
      expect(rows).toHaveLength(1);
      expect(rows[0]!.id).toBe(res.response.sessionId);
      expect(rows[0]!.authority).toBe("realtime");

      return { attempts: res.attempts, sessionRows: 1 };
    });
  });
});
