import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { TestPostgresInstance } from "./test-pg-helper.js";
import { createTestGameDatabase } from "./test-pg-helper.js";
import {
  PostgresGameSessionRepository,
  PostgresGameResultRepository,
} from "../db/postgres-repository.js";
import type { ServerGameSession, ServerGameAnswer, ServerGameResult } from "../domain/types.js";
import { SAMPLE_GAME_QUESTIONS } from "../domain/mock-data.js";
import { GameDomainService } from "../domain/game-service.js";
import { MockQuestionProvider } from "../domain/question-provider.js";

describe("Game DB Real PostgreSQL Persistence Proofs", () => {
  let dbInstance: TestPostgresInstance;
  let sessionRepo: PostgresGameSessionRepository;
  let resultRepo: PostgresGameResultRepository;
  let gameService: GameDomainService;

  beforeAll(async () => {
    dbInstance = await createTestGameDatabase();
    sessionRepo = new PostgresGameSessionRepository(dbInstance.sql);
    resultRepo = new PostgresGameResultRepository(dbInstance.sql);
    gameService = new GameDomainService(
      sessionRepo,
      resultRepo,
      new MockQuestionProvider(SAMPLE_GAME_QUESTIONS)
    );
  });

  afterAll(async () => {
    if (dbInstance) {
      await dbInstance.close();
    }
  });

  it("1. Proof: Real PostgreSQL engine is active and migration applied cleanly", () => {
    expect(dbInstance.isRealPostgres).toBe(true);
    expect(dbInstance.engine).toBeDefined();
  });

  it("2. Proof: game_sessions can persist and reload faithfully", async () => {
    const sessionId = "10000000-0000-4000-8000-000000000001";
    const userId = "20000000-0000-4000-8000-000000000099";
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);

    const session: ServerGameSession = {
      id: sessionId,
      userId,
      mode: "hizli-tur",
      scope: { mode: "karisik" },
      scopeLabel: "Karışık Soru Turu",
      status: "active",
      items: SAMPLE_GAME_QUESTIONS.slice(0, 10),
      answers: new Map(),
      createdAt: now,
      expiresAt,
      idempotencyKeys: new Set(),
    };

    await sessionRepo.create(session);

    const loaded = await sessionRepo.findById(sessionId);
    expect(loaded).not.toBeNull();
    expect(loaded?.id).toBe(sessionId);
    expect(loaded?.userId).toBe(userId);
    expect(loaded?.mode).toBe("hizli-tur");
    expect(loaded?.items.length).toBe(10);
    expect(loaded?.answers.size).toBe(0);
  });

  it("3. Proof: game_answers can persist and reload with scoring & combo metadata", async () => {
    const sessionId = "10000000-0000-4000-8000-000000000002";
    const userId = "20000000-0000-4000-8000-000000000099";
    const now = new Date();

    const session: ServerGameSession = {
      id: sessionId,
      userId,
      mode: "hizli-tur",
      scope: { mode: "karisik" },
      scopeLabel: "Karışık Soru Turu",
      status: "active",
      items: SAMPLE_GAME_QUESTIONS.slice(0, 10),
      answers: new Map(),
      createdAt: now,
      expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
      idempotencyKeys: new Set(),
    };

    await sessionRepo.create(session);

    const answer1: ServerGameAnswer = {
      itemId: "tarih-01#1",
      selectedIndex: 0,
      isCorrect: true,
      points: 100,
      comboAfter: 1,
      elapsedMs: 2500,
      answeredAt: new Date(),
      idempotencyKey: "idem-ans-001",
    };

    await sessionRepo.saveAnswer(sessionId, answer1, "active");

    const loaded = await sessionRepo.findById(sessionId);
    expect(loaded?.answers.size).toBe(1);
    const ans = loaded?.answers.get("tarih-01#1");
    expect(ans?.isCorrect).toBe(true);
    expect(ans?.points).toBe(100);
    expect(ans?.comboAfter).toBe(1);
    expect(ans?.elapsedMs).toBe(2500);
  });

  it("4. Proof: Duplicate answer on same session/item yields exactly ONE answer row & does not double score", async () => {
    const sessionId = "10000000-0000-4000-8000-000000000003";
    const userId = "20000000-0000-4000-8000-000000000099";
    const now = new Date();

    const session: ServerGameSession = {
      id: sessionId,
      userId,
      mode: "hizli-tur",
      scope: { mode: "karisik" },
      scopeLabel: "Karışık Soru Turu",
      status: "active",
      items: SAMPLE_GAME_QUESTIONS.slice(0, 10),
      answers: new Map(),
      createdAt: now,
      expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
      idempotencyKeys: new Set(),
    };

    await sessionRepo.create(session);

    const firstAnswer: ServerGameAnswer = {
      itemId: "tarih-01#1",
      selectedIndex: 0,
      isCorrect: true,
      points: 100,
      comboAfter: 1,
      elapsedMs: 2000,
      answeredAt: new Date(),
      idempotencyKey: "dup-idem-01",
    };

    await sessionRepo.saveAnswer(sessionId, firstAnswer, "active");

    // Second submission for the same item
    const duplicateAnswer: ServerGameAnswer = {
      itemId: "tarih-01#1",
      selectedIndex: 1,
      isCorrect: false,
      points: 0,
      comboAfter: 0,
      elapsedMs: 2100,
      answeredAt: new Date(),
      idempotencyKey: "dup-idem-01",
    };

    // ON CONFLICT (session_id, item_id) DO NOTHING preserves the original answer row
    await sessionRepo.saveAnswer(sessionId, duplicateAnswer, "active");

    const loaded = await sessionRepo.findById(sessionId);
    expect(loaded?.answers.size).toBe(1);
    const recorded = loaded?.answers.get("tarih-01#1");
    expect(recorded?.isCorrect).toBe(true);
    expect(recorded?.points).toBe(100);
    expect(recorded?.selectedIndex).toBe(0);
  });

  it("5. Proof: Parallel duplicate submissions produce exactly ONE authoritative persisted answer (race condition protection)", async () => {
    const sessionId = "10000000-0000-4000-8000-000000000004";
    const userId = "20000000-0000-4000-8000-000000000099";
    const now = new Date();

    const session: ServerGameSession = {
      id: sessionId,
      userId,
      mode: "hizli-tur",
      scope: { mode: "karisik" },
      scopeLabel: "Karışık Soru Turu",
      status: "active",
      items: SAMPLE_GAME_QUESTIONS.slice(0, 10),
      answers: new Map(),
      createdAt: now,
      expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
      idempotencyKeys: new Set(),
    };

    await sessionRepo.create(session);

    const answer: ServerGameAnswer = {
      itemId: "cografya-01#1",
      selectedIndex: 0,
      isCorrect: true,
      points: 100,
      comboAfter: 1,
      elapsedMs: 1500,
      answeredAt: new Date(),
    };

    // Concurrently launch 5 identical saves
    await Promise.all([
      sessionRepo.saveAnswer(sessionId, answer),
      sessionRepo.saveAnswer(sessionId, answer),
      sessionRepo.saveAnswer(sessionId, answer),
      sessionRepo.saveAnswer(sessionId, answer),
      sessionRepo.saveAnswer(sessionId, answer),
    ]);

    const loaded = await sessionRepo.findById(sessionId);
    expect(loaded?.answers.size).toBe(1);
  });

  it("6. Proof: Duplicate finish calls yield exactly ONE game_results row and return identical result", async () => {
    const sessionId = "10000000-0000-4000-8000-000000000005";
    const userId = "20000000-0000-4000-8000-000000000099";
    const now = new Date();

    const session: ServerGameSession = {
      id: sessionId,
      userId,
      mode: "hizli-tur",
      scope: { mode: "karisik" },
      scopeLabel: "Karışık Soru Turu",
      status: "active",
      items: SAMPLE_GAME_QUESTIONS.slice(0, 10),
      answers: new Map(),
      createdAt: now,
      expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
      idempotencyKeys: new Set(),
    };

    await sessionRepo.create(session);

    const result: ServerGameResult = {
      sessionId,
      userId,
      mode: "hizli-tur",
      scope: { mode: "karisik" },
      correctCount: 10,
      wrongCount: 0,
      accuracy: 100,
      bestCombo: 10,
      basePoints: 1000,
      comboPoints: 1125,
      perfectBonus: 250,
      totalScore: 2375,
      isPerfect: true,
      durationMs: 25000,
      createdAt: now.toISOString(),
    };

    await resultRepo.saveResult(result);
    await sessionRepo.finalizeSession(sessionId, result, now);

    // Duplicate save attempt
    await resultRepo.saveResult(result);

    const loadedResult = await resultRepo.findBySessionId(sessionId);
    expect(loadedResult).not.toBeNull();
    expect(loadedResult?.totalScore).toBe(2375);
    expect(loadedResult?.accuracy).toBe(100);

    const userResults = await resultRepo.findByUserId(userId);
    expect(userResults.length).toBe(1);
    expect(userResults[0].sessionId).toBe(sessionId);
  });

  it("7. Proof: Ownership isolation — user B cannot mutate or access user A's session", async () => {
    const userA = "30000000-0000-4000-8000-000000000001";
    const userB = "30000000-0000-4000-8000-000000000002";

    const sessionA = await gameService.startSession(userA, {
      mode: "hizli-tur",
      scope: { mode: "karisik" },
    });

    // User B attempts to access user A's session
    await expect(
      gameService.getSession(userB, sessionA.sessionId)
    ).rejects.toThrow(/Cannot access another user's session/);

    // User B attempts to submit answer to user A's session
    await expect(
      gameService.submitAnswer(userB, sessionA.sessionId, {
        itemId: sessionA.items[0].itemId,
        selectedIndex: 0,
        elapsedMs: 1000,
      })
    ).rejects.toThrow(/Cannot submit answer to another user's session/);
  });

  it("8. Proof: Process/repository recreation — session state persists and restores faithfully across connection cycles", async () => {
    const sessionId = "10000000-0000-4000-8000-000000000008";
    const userId = "20000000-0000-4000-8000-000000000099";
    const now = new Date();

    const session: ServerGameSession = {
      id: sessionId,
      userId,
      mode: "hizli-tur",
      scope: { mode: "karisik" },
      scopeLabel: "Karışık Soru Turu",
      status: "active",
      items: SAMPLE_GAME_QUESTIONS.slice(0, 10),
      answers: new Map(),
      createdAt: now,
      expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
      idempotencyKeys: new Set(),
    };

    await sessionRepo.create(session);
    await sessionRepo.saveAnswer(sessionId, {
      itemId: "tarih-01#1",
      selectedIndex: 0,
      isCorrect: true,
      points: 100,
      comboAfter: 1,
      elapsedMs: 2000,
      answeredAt: now,
    });

    // Simulate brand new process / server restart by creating fresh repository instances
    const freshSessionRepo = new PostgresGameSessionRepository(dbInstance.sql);
    const loaded = await freshSessionRepo.findById(sessionId);

    expect(loaded).not.toBeNull();
    expect(loaded?.id).toBe(sessionId);
    expect(loaded?.answers.size).toBe(1);
    expect(loaded?.answers.get("tarih-01#1")?.points).toBe(100);
  });
});
