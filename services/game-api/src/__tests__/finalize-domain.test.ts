/**
 * W11-G — `FinalizeGameSession` domain semantics (WAVE11_EXECUTION_BRIEF §4 W11-G, D-W11-13).
 *
 * Default lane: the in-memory adapters, plus the Postgres adapter on the existing game test database
 * (`createTestGameDatabase`, PGlite unless a live URL is configured) for the non-concurrent failure-injection proof.
 * Concurrency proofs live in `finalize.live-pg.test.ts` (live PG17 only).
 */

import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { isServiceError, type GameScope, type SessionStatus } from "@kpss/contracts";
import { GameDomainService } from "../domain/game-service.js";
import {
  InMemoryGameResultRepository,
  InMemoryGameSessionRepository,
  type GameResultRepository,
  type GameSessionRepository,
} from "../domain/repository.js";
import { MockQuestionProvider } from "../domain/question-provider.js";
import { SAMPLE_GAME_QUESTIONS } from "../domain/mock-data.js";
import { summarizeSession } from "../domain/scoring.js";
import {
  FinalizationError,
  canonicalJson,
  computeEvidenceDigest,
  evidenceFromStoredAnswers,
  parseFinalizeCommand,
  type FinalizeGameSessionRequest,
} from "../domain/finalize.js";
import type { ServerGameSession } from "../domain/types.js";
import { createTestGameDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import {
  PostgresGameResultRepository,
  PostgresGameSessionRepository,
} from "../db/postgres-repository.js";

const USER = "7a000000-0000-4000-8000-000000000001";

function makeSession(
  status: SessionStatus = "active",
  id: string = randomUUID(),
  authority: ServerGameSession["authority"] = "realtime"
): ServerGameSession {
  const now = new Date();
  return {
    id,
    userId: USER,
    mode: "hizli-tur",
    scope: { mode: "karisik" } as GameScope,
    scopeLabel: "Karışık Soru Turu",
    status,
    items: SAMPLE_GAME_QUESTIONS.slice(0, 10),
    answers: new Map(),
    createdAt: now,
    expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
    idempotencyKeys: new Set(),
    authority,
  };
}

function command(
  sessionId: string,
  answers: Array<[string, number | null]>,
  finalizationVersion = 1
): FinalizeGameSessionRequest {
  return {
    sessionId,
    finalizationVersion,
    source: "realtime-game",
    evidence: { answers: answers.map(([itemId, selectedIndex]) => ({ itemId, selectedIndex, elapsedMs: 1000 })) },
    requestedAt: "2026-11-18T10:00:00.000Z",
  };
}

async function expectFinalizeError(p: Promise<unknown>, code: string, statusCode: number) {
  try {
    await p;
    expect.unreachable(`expected ${code}`);
  } catch (err) {
    expect(isServiceError(err)).toBe(true);
    expect(err).toBeInstanceOf(FinalizationError);
    expect((err as FinalizationError).finalizeCode).toBe(code);
    expect((err as FinalizationError).statusCode).toBe(statusCode);
    return err as FinalizationError;
  }
  throw new Error("unreachable");
}

const ITEM = (i: number) => SAMPLE_GAME_QUESTIONS[i]!.id;

describe("W11-G evidence digest (order-preserving canonical JSON)", () => {
  it("sorts object keys recursively but preserves array order", () => {
    expect(canonicalJson({ b: 1, a: [{ y: 2, x: 1 }, 3] })).toBe('{"a":[{"x":1,"y":2},3],"b":1}');
  });

  it("the same answers in a different order have a different digest; key order does not matter", () => {
    const a = { answers: [{ itemId: "x", selectedIndex: 0, elapsedMs: 1 }, { itemId: "y", selectedIndex: 1, elapsedMs: 2 }] };
    const b = { answers: [a.answers[1]!, a.answers[0]!] };
    const reKeyed = { answers: a.answers.map((x) => ({ elapsedMs: x.elapsedMs, selectedIndex: x.selectedIndex, itemId: x.itemId })) };
    expect(computeEvidenceDigest(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(computeEvidenceDigest(a)).not.toBe(computeEvidenceDigest(b));
    expect(computeEvidenceDigest(a)).toBe(computeEvidenceDigest(reKeyed));
  });
});

describe("W11-G command parsing (closed v1 shape)", () => {
  const sid = "7b000000-0000-4000-8000-000000000001";
  const valid = () => ({
    sessionId: sid,
    finalizationVersion: 1,
    source: "realtime-game",
    evidence: { answers: [{ itemId: ITEM(0), selectedIndex: 0, elapsedMs: 10 }] },
    requestedAt: "2026-11-18T10:00:00.000Z",
  });

  it("accepts a valid command", () => {
    expect(parseFinalizeCommand(valid(), sid).finalizationVersion).toBe(1);
  });

  it("rejects version 0, extra properties, a path/body id mismatch and a non-realtime source with 400", () => {
    for (const bad of [
      { ...valid(), finalizationVersion: 0 },
      { ...valid(), extra: true },
      { ...valid(), source: "user-finish" },
    ]) {
      expect(() => parseFinalizeCommand(bad, sid)).toThrow();
    }
    expect(() => parseFinalizeCommand(valid(), "7b000000-0000-4000-8000-000000000002")).toThrow(/path/);
  });

  it("rejects duplicate itemIds as EVIDENCE_INVALID", () => {
    const body = valid();
    body.evidence.answers.push({ itemId: ITEM(0), selectedIndex: 1, elapsedMs: 5 });
    try {
      parseFinalizeCommand(body, sid);
      expect.unreachable();
    } catch (err) {
      expect((err as FinalizationError).finalizeCode).toBe("EVIDENCE_INVALID");
      expect((err as FinalizationError).statusCode).toBe(400);
    }
  });
});

describe("W11-G FinalizeGameSession — in-memory adapters", () => {
  let sessionRepo: InMemoryGameSessionRepository;
  let resultRepo: InMemoryGameResultRepository;
  let service: GameDomainService;

  beforeEach(() => {
    sessionRepo = new InMemoryGameSessionRepository();
    resultRepo = new InMemoryGameResultRepository();
    service = new GameDomainService(sessionRepo, resultRepo, new MockQuestionProvider(SAMPLE_GAME_QUESTIONS));
  });

  it("(1) user finish twice → identical responses, 1 result, 1 finalization, 1 outbox row, replay = 1", async () => {
    const s = await service.startSession(USER, { scope: { mode: "karisik" } });
    await service.submitAnswer(USER, s.sessionId, { itemId: s.items[0]!.itemId, selectedIndex: 0, elapsedMs: 900 });

    const first = await service.finishSession(USER, s.sessionId);
    const second = await service.finishSession(USER, s.sessionId);

    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(sessionRepo.listFinalizations()).toHaveLength(1);
    expect(sessionRepo.listFinalizations()[0]).toMatchObject({ finalizationVersion: 1, source: "user-finish" });
    expect(sessionRepo.listOutbox()).toHaveLength(1);
    expect(await resultRepo.findByUserId(USER)).toHaveLength(1);
    expect(service.finalizeMetrics.snapshot().values).toEqual({ replay: 1, conflict: 0 });
  });

  it("(2) service path, same version, different evidence → FINALIZATION_CONFLICT storedVersion 1; result unchanged; conflict = 1", async () => {
    const session = makeSession();
    await sessionRepo.create(session);
    const committed = await service.finalizeSessionCommand(command(session.id, [[ITEM(0), 0], [ITEM(1), 0]]));
    expect(committed.status).toBe("COMMITTED");

    const err = await expectFinalizeError(
      service.finalizeSessionCommand(command(session.id, [[ITEM(0), 1]])),
      "FINALIZATION_CONFLICT",
      409
    );
    expect(err.storedVersion).toBe(1);
    expect((await resultRepo.findBySessionId(session.id))?.totalScore).toBe(committed.result.totalScore);
    expect(sessionRepo.listOutbox()).toHaveLength(1);
    expect(service.finalizeMetrics.snapshot().values).toEqual({ replay: 0, conflict: 1 });
  });

  it("a stored scope the finalize contract cannot represent → SESSION_NOT_FINALIZABLE, nothing committed (fail closed)", async () => {
    const session = { ...makeSession(), scope: { mode: "ders" } as unknown as GameScope }; // ders without subjectSlug
    await sessionRepo.create(session);
    await expectFinalizeError(service.finalizeSessionCommand(command(session.id, [[ITEM(0), 0]])), "SESSION_NOT_FINALIZABLE", 409);
    expect(await resultRepo.findBySessionId(session.id)).toBeNull();
    expect(sessionRepo.listFinalizations()).toHaveLength(0);
    expect(sessionRepo.listOutbox()).toHaveLength(0);
  });

  it("replay of the same command → ALREADY_COMMITTED with the stored result", async () => {
    const session = makeSession();
    await sessionRepo.create(session);
    const cmd = command(session.id, [[ITEM(0), 0]]);
    const a = await service.finalizeSessionCommand(cmd);
    const b = await service.finalizeSessionCommand(cmd);
    expect(b.status).toBe("ALREADY_COMMITTED");
    expect(b.result).toEqual(a.result);
    expect(b.evidenceDigest).toBe(a.evidenceDigest);
    expect(service.finalizeMetrics.snapshot().values.replay).toBe(1);
  });

  it("(3) version 2 after version 1 committed → 409 FINALIZATION_CONFLICT naming version 1", async () => {
    const session = makeSession();
    await sessionRepo.create(session);
    await service.finalizeSessionCommand(command(session.id, [[ITEM(0), 0]]));
    const err = await expectFinalizeError(
      service.finalizeSessionCommand(command(session.id, [[ITEM(0), 0]], 2)),
      "FINALIZATION_CONFLICT",
      409
    );
    expect(err.storedVersion).toBe(1);
  });

  it("(4) abandoned and expired sessions → 409 SESSION_NOT_FINALIZABLE on both paths; nothing written", async () => {
    for (const status of ["abandoned", "expired"] as const) {
      const session = makeSession(status);
      await sessionRepo.create(session);
      await expectFinalizeError(service.finishSession(USER, session.id), "SESSION_NOT_FINALIZABLE", 409);
      await expectFinalizeError(
        service.finalizeSessionCommand(command(session.id, [[ITEM(0), 0]])),
        "SESSION_NOT_FINALIZABLE",
        409
      );
      expect(await resultRepo.findBySessionId(session.id)).toBeNull();
    }
    expect(sessionRepo.listFinalizations()).toHaveLength(0);
    expect(sessionRepo.listOutbox()).toHaveLength(0);
  });

  it("(5) evidence with an itemId not in the session → 400 EVIDENCE_INVALID; nothing written", async () => {
    const session = makeSession();
    await sessionRepo.create(session);
    await expectFinalizeError(
      service.finalizeSessionCommand(command(session.id, [[ITEM(0), 0], ["not-in-session#1", 0]])),
      "EVIDENCE_INVALID",
      400
    );
    expect(sessionRepo.listFinalizations()).toHaveLength(0);
    expect(sessionRepo.listOutbox()).toHaveLength(0);
    expect(await resultRepo.findBySessionId(session.id)).toBeNull();
    expect((await sessionRepo.findById(session.id))?.status).toBe("active");
  });

  it("(6) the service path re-scores: a claimed-correct wrong index scores 0; reordering changes digest and combo score", async () => {
    const wrong = makeSession();
    await sessionRepo.create(wrong);
    // Every sample item has correctIndex 0: index 1 is wrong whatever the caller claims.
    const r = await service.finalizeSessionCommand(command(wrong.id, [[ITEM(0), 1], [ITEM(1), 1]]));
    expect(r.result.correctCount).toBe(0);
    expect(r.result.totalScore).toBe(0);

    const a = makeSession();
    const b = makeSession();
    await sessionRepo.create(a);
    await sessionRepo.create(b);
    const ra = await service.finalizeSessionCommand(command(a.id, [[ITEM(0), 0], [ITEM(1), 0], [ITEM(2), 1]]));
    const rb = await service.finalizeSessionCommand(command(b.id, [[ITEM(0), 0], [ITEM(2), 1], [ITEM(1), 0]]));
    expect(ra.evidenceDigest).not.toBe(rb.evidenceDigest);
    expect(ra.result.totalScore).toBe(225); // combos 1,2,0 → 100 + 125
    expect(rb.result.totalScore).toBe(200); // combos 1,0,1 → 100 + 100
    expect(ra.result.bestCombo).toBe(2);
    expect(rb.result.bestCombo).toBe(1);
  });

  it("pre-0002 result row (no finalization): user → stored result, service → 409 storedVersion null; nothing written", async () => {
    const session = makeSession("completed", randomUUID(), "user");
    await sessionRepo.create(session);
    const legacy = {
      sessionId: session.id,
      userId: USER,
      mode: "hizli-tur" as const,
      scope: { mode: "karisik" } as GameScope,
      correctCount: 3,
      wrongCount: 1,
      accuracy: 75,
      bestCombo: 3,
      basePoints: 300,
      comboPoints: 75,
      perfectBonus: 0,
      totalScore: 375,
      isPerfect: false,
      durationMs: 4000,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    await resultRepo.saveResult(legacy);

    const finish = await service.finishSession(USER, session.id);
    expect(finish.result).toEqual(legacy);
    expect(finish.completedAt).toBe(legacy.createdAt);

    const err = await expectFinalizeError(
      service.finalizeSessionCommand(command(session.id, [[ITEM(0), 0]])),
      "FINALIZATION_CONFLICT",
      409
    );
    expect(err.storedVersion).toBeNull();
    expect(err.toJSON().error).toMatchObject({ failure: { code: "FINALIZATION_CONFLICT", storedVersion: null } });
    expect(sessionRepo.listFinalizations()).toHaveLength(0);
    expect(sessionRepo.listOutbox()).toHaveLength(0);
  });

  it("unknown session on the service path → 404 SESSION_NOT_FOUND", async () => {
    await expectFinalizeError(
      service.finalizeSessionCommand(command(randomUUID(), [[ITEM(0), 0]])),
      "SESSION_NOT_FOUND",
      404
    );
  });

  it("(13) a fully answered (completed, no result) session finalizes with the pre-Wave-11 score", async () => {
    const s = await service.startSession(USER, { scope: { mode: "karisik" } });
    // correct, correct, wrong, correct, correct, correct, timeout, correct, correct, correct
    const picks: Array<number | null> = [0, 0, 1, 0, 0, 0, null, 0, 0, 0];
    for (let i = 0; i < picks.length; i++) {
      await service.submitAnswer(USER, s.sessionId, {
        itemId: s.items[i]!.itemId,
        selectedIndex: picks[i]!,
        elapsedMs: 1000 + i * 10,
      });
    }
    const stored = (await sessionRepo.findById(s.sessionId))!;
    expect(stored.status).toBe("completed");
    expect(await resultRepo.findBySessionId(s.sessionId)).toBeNull();

    // The 970f06c finish computation: summarizeSession over the stored answers in Map order.
    const oracle = summarizeSession(Array.from(stored.answers.values()), stored.items.length);

    const finish = await service.finishSession(USER, s.sessionId);
    expect(finish.result).toMatchObject({ ...oracle, durationMs: 10450 });
    // Pinned fixture (combos 1,2,0,1,2,3,0,1,2,3): base 800 + combo 175 = 975.
    expect(finish.result).toMatchObject({
      correctCount: 8,
      wrongCount: 2,
      accuracy: 80,
      bestCombo: 3,
      basePoints: 800,
      comboPoints: 175,
      perfectBonus: 0,
      totalScore: 975,
      isPerfect: false,
    });
    expect(sessionRepo.listFinalizations()[0]?.evidenceDigest).toBe(
      computeEvidenceDigest(evidenceFromStoredAnswers(stored))
    );
  });

  it("(8) the outbox write throws → no finalization, no result, session status/completed_at unchanged (both cases)", async () => {
    const failing = new InMemoryGameSessionRepository({
      outboxWriter: () => {
        throw new Error("injected outbox failure");
      },
    });
    const results = new InMemoryGameResultRepository();
    const svc = new GameDomainService(failing, results, new MockQuestionProvider(SAMPLE_GAME_QUESTIONS));

    await runFailureInjection(svc, failing, results);
  });

  it("a late answer racing a committed finalization is refused (409) and never reopens the session", async () => {
    await runLateAnswerAfterFinalization(service, sessionRepo, resultRepo);
    expect(sessionRepo.listOutbox()).toHaveLength(1);
  });

  it("the 3-argument constructor stays valid and the counter defaults to zero", () => {
    expect(service.finalizeMetrics.snapshot()).toEqual({
      name: "game_finalize_duplicates_total",
      values: { replay: 0, conflict: 0 },
    });
  });
});

async function runFailureInjection(
  svc: GameDomainService,
  sessionRepo: GameSessionRepository,
  resultRepo: GameResultRepository
): Promise<void> {
  // Case A: partially answered, still active.
  const partial = await svc.startSession(USER, { scope: { mode: "karisik" } });
  await svc.submitAnswer(USER, partial.sessionId, { itemId: partial.items[0]!.itemId, selectedIndex: 0, elapsedMs: 10 });
  const beforeA = (await sessionRepo.findById(partial.sessionId))!;
  await expect(svc.finishSession(USER, partial.sessionId)).rejects.toThrow(/injected outbox failure/);
  const afterA = (await sessionRepo.findById(partial.sessionId))!;
  expect(afterA.status).toBe("active");
  expect(afterA.status).toBe(beforeA.status);
  expect(afterA.completedAt).toEqual(beforeA.completedAt);
  expect(await sessionRepo.findFinalization(partial.sessionId)).toBeNull();
  expect(await resultRepo.findBySessionId(partial.sessionId)).toBeNull();

  // Case B: fully answered — `completed` with no result.
  const full = await svc.startSession(USER, { scope: { mode: "karisik" } });
  for (const item of full.items) {
    await svc.submitAnswer(USER, full.sessionId, { itemId: item.itemId, selectedIndex: 0, elapsedMs: 10 });
  }
  const beforeB = (await sessionRepo.findById(full.sessionId))!;
  expect(beforeB.status).toBe("completed");
  await expect(svc.finishSession(USER, full.sessionId)).rejects.toThrow(/injected outbox failure/);
  const afterB = (await sessionRepo.findById(full.sessionId))!;
  expect(afterB.status).toBe("completed");
  expect(afterB.completedAt).toEqual(beforeB.completedAt);
  expect(await sessionRepo.findFinalization(full.sessionId)).toBeNull();
  expect(await resultRepo.findBySessionId(full.sessionId)).toBeNull();
}

/**
 * Deterministic interleaving of the D-W11-13 race: `submitAnswer` pre-reads an `active` session, then a user finish
 * commits BEFORE the answer write. The write must be refused (409, nothing stored) and the post-commit invariant must
 * hold: session `completed`, one result, frozen evidence, and a plain `/finish` replay is ALREADY_COMMITTED.
 */
async function runLateAnswerAfterFinalization(
  svc: GameDomainService,
  sessionRepo: GameSessionRepository,
  resultRepo: GameResultRepository
): Promise<void> {
  const s = await svc.startSession(USER, { scope: { mode: "karisik" } });
  await svc.submitAnswer(USER, s.sessionId, { itemId: s.items[0]!.itemId, selectedIndex: 0, elapsedMs: 10 });

  const originalFindById = sessionRepo.findById.bind(sessionRepo);
  let interleaved = false;
  let committed: Awaited<ReturnType<GameDomainService["finishSession"]>> | undefined;
  sessionRepo.findById = async (id: string) => {
    const snapshot = await originalFindById(id);
    if (!interleaved) {
      interleaved = true;
      committed = await svc.finishSession(USER, id);
    }
    return snapshot;
  };
  let lateError: unknown;
  try {
    await svc.submitAnswer(USER, s.sessionId, { itemId: s.items[1]!.itemId, selectedIndex: 0, elapsedMs: 10 });
  } catch (err) {
    lateError = err;
  } finally {
    sessionRepo.findById = originalFindById;
  }
  expect(interleaved).toBe(true);
  expect(isServiceError(lateError)).toBe(true);
  expect((lateError as { statusCode: number }).statusCode).toBe(409);
  expect((lateError as { code: string }).code).toBe("CONFLICT");

  const stored = (await sessionRepo.findById(s.sessionId))!;
  expect(stored.status).toBe("completed");
  expect(stored.answers.size).toBe(1);
  expect(stored.answers.has(s.items[1]!.itemId)).toBe(false);
  expect((await sessionRepo.findFinalization(s.sessionId))?.evidenceDigest).toBe(
    computeEvidenceDigest(evidenceFromStoredAnswers(stored))
  );
  expect(await resultRepo.findBySessionId(s.sessionId)).not.toBeNull();

  const conflictsBefore = svc.finalizeMetrics.snapshot().values.conflict;
  const replay = await svc.finishSession(USER, s.sessionId);
  expect(replay).toEqual(committed);
  expect(svc.finalizeMetrics.snapshot().values.conflict).toBe(conflictsBefore);

  // Still closed for any further answer.
  await expect(
    svc.submitAnswer(USER, s.sessionId, { itemId: s.items[2]!.itemId, selectedIndex: 0, elapsedMs: 10 })
  ).rejects.toMatchObject({ statusCode: 409 });
  expect((await sessionRepo.findById(s.sessionId))!.answers.size).toBe(1);
}

describe("W11-G saveAnswer guard — repository level", () => {
  it("in-memory: saveAnswer on a finalized session returns `closed` and changes nothing; a stored item is `duplicate`", async () => {
    const repo = new InMemoryGameSessionRepository();
    const results = new InMemoryGameResultRepository();
    const svc = new GameDomainService(repo, results, new MockQuestionProvider(SAMPLE_GAME_QUESTIONS));
    const session = makeSession();
    await repo.create(session);
    const answer = {
      itemId: ITEM(0),
      selectedIndex: 0,
      isCorrect: true,
      points: 100,
      comboAfter: 1,
      elapsedMs: 10,
      answeredAt: new Date(),
    };
    expect(await repo.saveAnswer(session.id, answer, "active")).toBe("saved");
    expect(await repo.saveAnswer(session.id, { ...answer, selectedIndex: 1 }, "active")).toBe("duplicate");
    expect((await repo.findById(session.id))!.answers.get(ITEM(0))!.selectedIndex).toBe(0);

    await svc.finalizeSessionCommand(command(session.id, [[ITEM(0), 0]]));
    expect(await repo.saveAnswer(session.id, { ...answer, itemId: ITEM(1) }, "active")).toBe("closed");
    const after = (await repo.findById(session.id))!;
    expect(after.status).toBe("completed");
    expect(after.answers.size).toBe(1);
    expect(await repo.saveAnswer(randomUUID(), answer, "active")).toBe("closed");
  });
});

describe("W11-G FinalizeGameSession — Postgres adapter on the game test database (non-concurrent)", () => {
  let db: TestPostgresInstance | undefined;

  afterAll(async () => {
    if (db) await db.close();
  });

  it("(8) the outbox insert throws inside the transaction → everything rolls back (both cases)", async () => {
    db = await createTestGameDatabase();
    const failing = new PostgresGameSessionRepository(db.sql, {
      outboxWriter: async () => {
        throw new Error("injected outbox failure");
      },
    });
    const results = new PostgresGameResultRepository(db.sql);
    const svc = new GameDomainService(failing, results, new MockQuestionProvider(SAMPLE_GAME_QUESTIONS));
    await runFailureInjection(svc, failing, results);

    // And with the real writer the same session then commits exactly once.
    const ok = new PostgresGameSessionRepository(db.sql);
    const okSvc = new GameDomainService(ok, results, new MockQuestionProvider(SAMPLE_GAME_QUESTIONS));
    const s = await okSvc.startSession(USER, { scope: { mode: "karisik" } });
    const a = await okSvc.finishSession(USER, s.sessionId);
    const b = await okSvc.finishSession(USER, s.sessionId);
    expect(b).toEqual(a);
    const [{ n }] = (await db.sql`SELECT COUNT(*)::int AS n FROM game_outbox WHERE aggregate_id = ${s.sessionId}`) as unknown as Array<{ n: number }>;
    expect(n).toBe(1);
    expect(okSvc.finalizeMetrics.snapshot().values.replay).toBe(1);
  });

  it("a late answer racing a committed finalization is refused (409); the row stays completed with frozen evidence", async () => {
    db ??= await createTestGameDatabase();
    const repo = new PostgresGameSessionRepository(db.sql);
    const results = new PostgresGameResultRepository(db.sql);
    const svc = new GameDomainService(repo, results, new MockQuestionProvider(SAMPLE_GAME_QUESTIONS));
    await runLateAnswerAfterFinalization(svc, repo, results);
  });
});
