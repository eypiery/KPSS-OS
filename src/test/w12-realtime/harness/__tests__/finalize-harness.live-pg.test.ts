/**
 * @fileoverview W12-H live-PG17 tests 1, 2, 5, 6, 7 — Finalize retries, concurrency, late finalize (`W12-OWN-4`),
 * golden scenario score parity, and safe-terminated zero-finalize invariant
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-3/8/13, §4 "W12-H" tests 1, 2, 5, 6, 7).
 *
 *   W12_LIVE_PG_REQUIRED=1 W12_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run src/test/w12-realtime/harness/__tests__/finalize-harness.live-pg.test.ts
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { SAMPLE_GAME_QUESTIONS } from "../../../../../services/game-api/src/domain/mock-data.js";
import type { QuestionProvider } from "../../../../../services/game-api/src/domain/question-provider.js";
import type { ServerGameItem } from "../../../../../services/game-api/src/domain/types.js";
import {
  W12_LIVE_PG_REQUIRED,
  createGameScratchDatabase,
  type GameScratchDatabase,
} from "../../../../../services/game-api/src/__tests__/support/w12-live-pg.js";
import type { GameCoreFinalizeSessionRequest } from "../../../../../packages/contracts/src/game-finalize-session.js";
import type { GameScope } from "../../../../../packages/contracts/src/game.js";
import { buildFinalizeRequest } from "../../model/evidence.js";
import type { SessionScenarioGolden } from "../../scenarios/build-scenarios.js";
import { launchStack, type LaunchedStack } from "../launch-stack.js";
import { createReserveClient } from "../reserve-client-ref.js";
import { createFinalizeClient } from "../finalize-client-ref.js";
import {
  buildScenarioServerItems,
  playGoldenScenarioAgainstStack,
  playSafeTerminatedSessionAgainstStack,
} from "../play-session.js";
import { recordHarnessTestResult, type W12HTestId } from "../report.js";

class MutableQuestionProvider implements QuestionProvider {
  private items: ServerGameItem[];

  constructor(initial: ServerGameItem[]) {
    this.items = [...initial];
  }

  public setItems(next: ServerGameItem[]): void {
    this.items = [...next];
  }

  public async countAvailableQuestions(scope: GameScope): Promise<number> {
    return this.filterByScope(scope).length;
  }

  public async getQuestionsForScope(scope: GameScope, count: number): Promise<ServerGameItem[]> {
    return this.filterByScope(scope).slice(0, count);
  }

  private filterByScope(scope: GameScope): ServerGameItem[] {
    if (scope.mode === "ders") {
      return this.items.filter((i) => i.subjectSlug === scope.subjectSlug);
    }
    if (scope.mode === "konu") {
      return this.items.filter((i) => i.subjectSlug === scope.subjectSlug && i.topicSlug === scope.topicSlug);
    }
    return this.items;
  }
}

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
const SCENARIO_GOLDEN_PATH = path.join(
  REPO_ROOT,
  "contracts/conformance/realtime-game.session-scenarios.v1.golden.json"
);

describe.skipIf(!W12_LIVE_PG_REQUIRED)("W12-H finalize harness — live PostgreSQL 17", () => {
  let db: GameScratchDatabase;
  let stack: LaunchedStack;
  let questionProvider: MutableQuestionProvider;

  beforeAll(async () => {
    db = await createGameScratchDatabase("w12h_fin");
    questionProvider = new MutableQuestionProvider(SAMPLE_GAME_QUESTIONS);
    stack = await launchStack({ db, questionProvider });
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

  it("(1) 50 sequential retries of one finalize body -> 1 COMMITTED + 49 ALREADY_COMMITTED; 1 result, 1 outbox", async () => {
    await runReported("finalize-50-retries", async () => {
      questionProvider.setItems(SAMPLE_GAME_QUESTIONS);
      const userSub = randomUUID();
      const token = await stack.mint(userSub);
      const reserveClient = createReserveClient({
        gameApiUrl: stack.gameApiUrl,
        callerId: stack.serviceAuth.callerId,
        credential: stack.serviceAuth.credential,
      });
      const finalizeClient = createFinalizeClient({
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

      const body: GameCoreFinalizeSessionRequest = buildFinalizeRequest(
        reserved.response.sessionId,
        {
          answers: reserved.response.items.slice(0, 3).map((item) => ({
            itemId: item.itemId,
            selectedIndex: item.serverAnswerKey.correctIndex,
            elapsedMs: 900,
          })),
        },
        "2026-11-20T12:05:00.000Z"
      );

      let committed = 0;
      let alreadyCommitted = 0;
      const resultsJson = new Set<string>();

      for (let i = 0; i < 50; i += 1) {
        const res = await finalizeClient.finalize(body);
        expect(res.ok).toBe(true);
        if (!res.ok) throw new Error("finalize failed");
        if (res.response.status === "COMMITTED") committed += 1;
        else if (res.response.status === "ALREADY_COMMITTED") alreadyCommitted += 1;
        resultsJson.add(JSON.stringify(res.response.result));
      }

      expect(committed).toBe(1);
      expect(alreadyCommitted).toBe(49);
      expect(resultsJson.size).toBe(1);
      expect(await dbCounts(reserved.response.sessionId)).toEqual({ f: 1, r: 1, o: 1 });

      return { committed, alreadyCommitted, results: 1, outboxRows: 1 };
    });
  });

  it("(2) 16 concurrent identical finalizes -> 1 COMMITTED + 15 ALREADY_COMMITTED; duplicate replay counter delta = 15", async () => {
    await runReported("finalize-16-concurrent", async () => {
      questionProvider.setItems(SAMPLE_GAME_QUESTIONS);
      const userSub = randomUUID();
      const token = await stack.mint(userSub);
      const reserveClient = createReserveClient({
        gameApiUrl: stack.gameApiUrl,
        callerId: stack.serviceAuth.callerId,
        credential: stack.serviceAuth.credential,
      });
      const finalizeClient = createFinalizeClient({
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

      const body = buildFinalizeRequest(
        reserved.response.sessionId,
        {
          answers: reserved.response.items.slice(0, 2).map((item) => ({
            itemId: item.itemId,
            selectedIndex: item.serverAnswerKey.correctIndex,
            elapsedMs: 1000,
          })),
        },
        "2026-11-20T12:06:00.000Z"
      );

      const replayBefore = stack.app.finalizeMetrics.snapshot().values.replay;
      const outcomes = await Promise.all(Array.from({ length: 16 }, () => finalizeClient.finalize(body)));
      const replayDelta = stack.app.finalizeMetrics.snapshot().values.replay - replayBefore;

      const committed = outcomes.filter((o) => o.ok && o.response.status === "COMMITTED").length;
      const alreadyCommitted = outcomes.filter((o) => o.ok && o.response.status === "ALREADY_COMMITTED").length;

      expect(committed).toBe(1);
      expect(alreadyCommitted).toBe(15);
      expect(replayDelta).toBe(15);
      expect(await dbCounts(reserved.response.sessionId)).toEqual({ f: 1, r: 1, o: 1 });

      return { committed, alreadyCommitted, replayMetricDelta: replayDelta, outboxRows: 1 };
    });
  });

  it("(5) late finalize (expires_at set in the past via SQL) -> COMMITTED (W12-OWN-4 baseline pinned)", async () => {
    await runReported("late-finalize-committed", async () => {
      questionProvider.setItems(SAMPLE_GAME_QUESTIONS);
      const userSub = randomUUID();
      const token = await stack.mint(userSub);
      const reserveClient = createReserveClient({
        gameApiUrl: stack.gameApiUrl,
        callerId: stack.serviceAuth.callerId,
        credential: stack.serviceAuth.credential,
      });
      const finalizeClient = createFinalizeClient({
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

      await db.sql`
        UPDATE game_sessions
        SET expires_at = NOW() - INTERVAL '2 hours'
        WHERE id = ${reserved.response.sessionId}
      `;

      const body = buildFinalizeRequest(
        reserved.response.sessionId,
        {
          answers: [
            {
              itemId: reserved.response.items[0]!.itemId,
              selectedIndex: reserved.response.items[0]!.serverAnswerKey.correctIndex,
              elapsedMs: 800,
            },
          ],
        },
        "2026-11-20T14:00:00.000Z"
      );

      const res = await finalizeClient.finalize(body);
      expect(res.ok).toBe(true);
      if (!res.ok) throw new Error("late finalize did not succeed");
      expect(res.response.status).toBe("COMMITTED");
      expect(await dbCounts(reserved.response.sessionId)).toEqual({ f: 1, r: 1, o: 1 });

      return { committed: 1, outboxRows: 1 };
    });
  });

  it("(6) server score equals model advisory score for every finalizing scenario in the golden", async () => {
    await runReported("server-score-parity", async () => {
      const golden = JSON.parse(fs.readFileSync(SCENARIO_GOLDEN_PATH, "utf8")) as SessionScenarioGolden;
      const finalizingScenarios = golden.scenarios.filter((s) => s.expect.finalizeBodies.length > 0);
      expect(finalizingScenarios.length).toBeGreaterThan(0);

      let verifiedScenarios = 0;
      for (const scenario of finalizingScenarios) {
        questionProvider.setItems(buildScenarioServerItems(scenario));
        const played = await playGoldenScenarioAgainstStack(scenario, stack);
        expect(played.finalizeResults).toHaveLength(1);
        const fin = played.finalizeResults[0]!;
        expect(fin.ok).toBe(true);
        if (!fin.ok) throw new Error(`Scenario ${scenario.name} finalize failed`);

        expect(fin.response.status).toBe("COMMITTED");
        expect(played.modelAdvisoryScore).toBe(scenario.expect.finalAdvisoryScore);
        // Live advisory score equals authoritative basePoints + comboPoints (and totalScore when non-perfect).
        expect(fin.response.result.basePoints + fin.response.result.comboPoints).toBe(
          scenario.expect.finalAdvisoryScore
        );
        expect(fin.response.result.totalScore).toBe(scenario.expect.finalAdvisoryScore);
        verifiedScenarios += 1;
      }

      return { verifiedScenarios };
    });
  });

  it("(7) safe-terminated scenario -> 0 finalize requests sent; session stays active with 0 results/outbox", async () => {
    await runReported("safe-terminated-no-finalize", async () => {
      questionProvider.setItems(SAMPLE_GAME_QUESTIONS);
      const played = await playSafeTerminatedSessionAgainstStack(stack);

      expect(played.finalizeCallsCount).toBe(0);
      expect(played.tombstoneWritten).toBe(true);

      const [sessionRow] = await db.sql<Array<{ status: string; authority: string }>>`
        SELECT status, authority FROM game_sessions WHERE id = ${played.sessionId}
      `;
      expect(sessionRow).toEqual({ status: "active", authority: "realtime" });
      expect(await dbCounts(played.sessionId)).toEqual({ f: 0, r: 0, o: 0 });

      return { finalizeCalls: 0, resultRows: 0, outboxRows: 0 };
    });
  });
});
