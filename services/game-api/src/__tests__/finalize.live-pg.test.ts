/**
 * W11-G — `FinalizeGameSession` on live PostgreSQL 17 (WAVE11_EXECUTION_BRIEF §4 W11-G tests 1, 7, 8).
 *
 *   W11_LIVE_PG_REQUIRED=1 W11_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run services/game-api/src/__tests__/finalize.live-pg.test.ts
 *
 * `W11_LIVE_PG_REQUIRED` unset → SKIPPED (evidence of nothing). With `=1` a missing URL or unreachable server FAILS in
 * `beforeAll`. Each describe creates and drops its own scratch database (never PGlite: concurrency proofs).
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import type { GameScope } from "@kpss/contracts";
import { GameDomainService } from "../domain/game-service.js";
import { MockQuestionProvider } from "../domain/question-provider.js";
import { SAMPLE_GAME_QUESTIONS } from "../domain/mock-data.js";
import { FinalizationError, type FinalizeGameSessionRequest } from "../domain/finalize.js";
import type { ServerGameSession } from "../domain/types.js";
import {
  PostgresGameResultRepository,
  PostgresGameSessionRepository,
} from "../db/postgres-repository.js";
import {
  W11_LIVE_PG_REQUIRED,
  W11_LIVE_PG_URL,
  createGameScratchDatabase as createW11GameScratchDatabase,
  type GameScratchDatabase,
} from "./support/w11-live-pg.js";
import {
  W12_LIVE_PG_REQUIRED,
  W12_LIVE_PG_URL,
  createGameScratchDatabase as createW12GameScratchDatabase,
} from "./support/w12-live-pg.js";

const LIVE_PG_REQUIRED = W11_LIVE_PG_REQUIRED || W12_LIVE_PG_REQUIRED;
const LIVE_PG_URL = W12_LIVE_PG_URL ?? W11_LIVE_PG_URL;

const USER = "7e000000-0000-4000-8000-000000000001";
const ITEM = (i: number) => SAMPLE_GAME_QUESTIONS[i]!.id;

function session(): ServerGameSession {
  const now = new Date();
  return {
    id: randomUUID(),
    userId: USER,
    mode: "hizli-tur",
    scope: { mode: "karisik" } as GameScope,
    scopeLabel: "Karışık Soru Turu",
    status: "active",
    items: SAMPLE_GAME_QUESTIONS.slice(0, 10),
    answers: new Map(),
    createdAt: now,
    expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
    idempotencyKeys: new Set(),
    authority: "realtime",
  };
}

function command(sessionId: string, answers: Array<[string, number | null]>): FinalizeGameSessionRequest {
  return {
    sessionId,
    finalizationVersion: 1,
    source: "realtime-game",
    evidence: { answers: answers.map(([itemId, selectedIndex]) => ({ itemId, selectedIndex, elapsedMs: 700 })) },
    requestedAt: "2026-11-18T10:00:00.000Z",
  };
}

describe.skipIf(!LIVE_PG_REQUIRED)("W11-G FinalizeGameSession — live PostgreSQL 17", () => {
  let db: GameScratchDatabase;
  let sessionRepo: PostgresGameSessionRepository;
  let resultRepo: PostgresGameResultRepository;
  let service: GameDomainService;

  async function counts(sessionId: string) {
    const [row] = await db.sql<Array<{ f: number; r: number; o: number }>>`
      SELECT
        (SELECT COUNT(*)::int FROM game_session_finalizations WHERE session_id = ${sessionId}) AS f,
        (SELECT COUNT(*)::int FROM game_results WHERE session_id = ${sessionId}) AS r,
        (SELECT COUNT(*)::int FROM game_outbox WHERE aggregate_id = ${sessionId}) AS o
    `;
    return row!;
  }

  beforeAll(async () => {
    if (!LIVE_PG_URL) {
      throw new Error(
        "W11_LIVE_PG_REQUIRED=1 or W12_LIVE_PG_REQUIRED=1 but neither W12_LIVE_PG_URL nor W11_LIVE_PG_URL is set"
      );
    }
    db = W12_LIVE_PG_URL
      ? await createW12GameScratchDatabase("w11g_game")
      : await createW11GameScratchDatabase();
    sessionRepo = new PostgresGameSessionRepository(db.sql);
    resultRepo = new PostgresGameResultRepository(db.sql);
    service = new GameDomainService(sessionRepo, resultRepo, new MockQuestionProvider(SAMPLE_GAME_QUESTIONS));
  }, 60_000);

  afterAll(async () => {
    if (db) await db.drop();
  });

  it("runs on a real PostgreSQL >= 17 server with migration 0002 applied (idempotent re-run)", async () => {
    const [{ v }] = await db.sql<Array<{ v: string }>>`SELECT current_setting('server_version') AS v`;
    expect(Number(v.split(".")[0])).toBeGreaterThanOrEqual(17);
    const { runGameMigrations } = await import("../db/migrate.js");
    await runGameMigrations(db.sql);
    const tables = await db.sql<Array<{ t: string }>>`
      SELECT table_name AS t FROM information_schema.tables
      WHERE table_name IN ('game_session_finalizations', 'game_outbox') ORDER BY 1`;
    expect(tables.map((r) => r.t)).toEqual(["game_outbox", "game_session_finalizations"]);
  });

  it("(1) user finish twice → identical responses; exactly 1 finalization, 1 result, 1 outbox row; replay = 1", async () => {
    const s = await service.startSession(USER, { scope: { mode: "karisik" } });
    await service.submitAnswer(USER, s.sessionId, { itemId: s.items[0]!.itemId, selectedIndex: 0, elapsedMs: 500 });
    const before = service.finalizeMetrics.snapshot().values.replay;
    const a = await service.finishSession(USER, s.sessionId);
    const b = await service.finishSession(USER, s.sessionId);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(await counts(s.sessionId)).toEqual({ f: 1, r: 1, o: 1 });
    expect(service.finalizeMetrics.snapshot().values.replay - before).toBe(1);

    const [row] = await db.sql<Array<{ envelope: { type: string; payload: { totalScore: number } }; published_at: Date | null }>>`
      SELECT envelope, published_at FROM game_outbox WHERE aggregate_id = ${s.sessionId}`;
    expect(row!.envelope.type).toBe("game.session.completed");
    expect(row!.envelope.payload.totalScore).toBe(a.result.totalScore);
    expect(row!.published_at).toBeNull();
  });

  it("(7a) 20 concurrent identical finalize calls → 1 result, 1 outbox row, 19 ALREADY_COMMITTED", async () => {
    const s = session();
    await sessionRepo.create(s);
    const cmd = command(s.id, [[ITEM(0), 0], [ITEM(1), 0], [ITEM(2), 1]]);
    const before = service.finalizeMetrics.snapshot().values.replay;

    const outcomes = await Promise.all(Array.from({ length: 20 }, () => service.finalizeSessionCommand(cmd)));

    expect(outcomes.filter((o) => o.status === "COMMITTED")).toHaveLength(1);
    expect(outcomes.filter((o) => o.status === "ALREADY_COMMITTED")).toHaveLength(19);
    expect(new Set(outcomes.map((o) => JSON.stringify(o.result))).size).toBe(1);
    expect(await counts(s.id)).toEqual({ f: 1, r: 1, o: 1 });
    expect(service.finalizeMetrics.snapshot().values.replay - before).toBe(19);
  });

  it("(7b) 10 concurrent conflicting digests → 1 committed, 9 FINALIZATION_CONFLICT, no partial rows", async () => {
    const s = session();
    await sessionRepo.create(s);
    const before = service.finalizeMetrics.snapshot().values.conflict;
    // Ten distinct evidences (different item subsets / choices) → ten distinct digests.
    const cmds = Array.from({ length: 10 }, (_, i) => command(s.id, [[ITEM(i), i % 2 === 0 ? 0 : 1]]));

    const settled = await Promise.allSettled(cmds.map((c) => service.finalizeSessionCommand(c)));

    const committed = settled.filter((r) => r.status === "fulfilled");
    const rejected = settled.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(committed).toHaveLength(1);
    expect((committed[0] as PromiseFulfilledResult<{ status: string }>).value.status).toBe("COMMITTED");
    expect(rejected).toHaveLength(9);
    for (const r of rejected) {
      expect(r.reason).toBeInstanceOf(FinalizationError);
      expect((r.reason as FinalizationError).finalizeCode).toBe("FINALIZATION_CONFLICT");
      expect((r.reason as FinalizationError).storedVersion).toBe(1);
    }
    expect(await counts(s.id)).toEqual({ f: 1, r: 1, o: 1 });
    expect(service.finalizeMetrics.snapshot().values.conflict - before).toBe(9);
    const [{ status }] = await db.sql<Array<{ status: string }>>`SELECT status FROM game_sessions WHERE id = ${s.id}`;
    expect(status).toBe("completed");
  });

  it("(8) the outbox insert throws → rollback leaves no rows and the session status/completed_at unchanged (both cases)", async () => {
    const failing = new PostgresGameSessionRepository(db.sql, {
      outboxWriter: async () => {
        throw new Error("injected outbox failure");
      },
    });
    const svc = new GameDomainService(failing, resultRepo, new MockQuestionProvider(SAMPLE_GAME_QUESTIONS));

    const partial = await svc.startSession(USER, { scope: { mode: "karisik" } });
    await svc.submitAnswer(USER, partial.sessionId, { itemId: partial.items[0]!.itemId, selectedIndex: 0, elapsedMs: 10 });
    const full = await svc.startSession(USER, { scope: { mode: "karisik" } });
    for (const item of full.items) {
      await svc.submitAnswer(USER, full.sessionId, { itemId: item.itemId, selectedIndex: 0, elapsedMs: 10 });
    }

    for (const [id, expectedStatus] of [
      [partial.sessionId, "active"],
      [full.sessionId, "completed"],
    ] as const) {
      const [before] = await db.sql<Array<{ status: string; completed_at: Date | null }>>`
        SELECT status, completed_at FROM game_sessions WHERE id = ${id}`;
      expect(before!.status).toBe(expectedStatus);
      await expect(svc.finishSession(USER, id)).rejects.toThrow(/injected outbox failure/);
      const [after] = await db.sql<Array<{ status: string; completed_at: Date | null }>>`
        SELECT status, completed_at FROM game_sessions WHERE id = ${id}`;
      expect(after).toEqual(before);
      expect(await counts(id)).toEqual({ f: 0, r: 0, o: 0 });
    }
  });

  it("answers racing a user finish never reopen the session: completed, 1 result, frozen evidence, replay = ALREADY_COMMITTED", async () => {
    const { computeEvidenceDigest, evidenceFromStoredAnswers } = await import("../domain/finalize.js");
    for (let round = 0; round < 5; round += 1) {
      const s = await service.startSession(USER, { scope: { mode: "karisik" } });
      await service.submitAnswer(USER, s.sessionId, { itemId: s.items[0]!.itemId, selectedIndex: 0, elapsedMs: 10 });

      const answers = s.items
        .slice(1)
        .map((item) => service.submitAnswer(USER, s.sessionId, { itemId: item.itemId, selectedIndex: 0, elapsedMs: 10 }));
      const finish = service.finishSession(USER, s.sessionId);
      const settled = await Promise.allSettled([...answers, finish]);

      const finished = settled[settled.length - 1]!;
      expect(finished.status).toBe("fulfilled");
      for (const r of settled.slice(0, -1)) {
        if (r.status === "rejected") expect((r.reason as { statusCode: number }).statusCode).toBe(409);
      }

      const stored = (await sessionRepo.findById(s.sessionId))!;
      expect(stored.status).toBe("completed");
      expect(await counts(s.sessionId)).toEqual({ f: 1, r: 1, o: 1 });
      expect((await sessionRepo.findFinalization(s.sessionId))!.evidenceDigest).toBe(
        computeEvidenceDigest(evidenceFromStoredAnswers(stored))
      );

      const conflictsBefore = service.finalizeMetrics.snapshot().values.conflict;
      const replay = await service.finishSession(USER, s.sessionId);
      expect(replay).toEqual((finished as PromiseFulfilledResult<typeof replay>).value);
      expect(service.finalizeMetrics.snapshot().values.conflict).toBe(conflictsBefore);
    }
  });

  it("the envelope CHECK rejects an outbox envelope above 8 192 bytes", async () => {
    await expect(
      db.sql`INSERT INTO game_outbox (id, event_id, event_type, aggregate_id, envelope)
             VALUES (${randomUUID()}, ${randomUUID()}, 'x', 'y', ${db.sql.json({ pad: randomPad(20000) })})`
    ).rejects.toThrow(/chk_game_outbox_envelope_size/);
  });
});

/** Incompressible padding (pg_column_size measures the TOAST-compressed size). */
function randomPad(n: number): string {
  let out = "";
  while (out.length < n) out += randomUUID();
  return out.slice(0, n);
}
