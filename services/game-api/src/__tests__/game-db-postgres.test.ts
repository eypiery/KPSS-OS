import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { runGameMigrations } from "../db/migrate.js";
import {
  PostgresGameSessionRepository,
  PostgresGameResultRepository,
} from "../db/postgres-repository.js";
import type { ServerGameSession, ServerGameAnswer, ServerGameResult } from "../domain/types.js";
import { SAMPLE_GAME_QUESTIONS } from "../domain/mock-data.js";

const testDbUrl = process.env.TEST_GAME_DATABASE_URL ?? process.env.GAME_DATABASE_URL;

describe("Game DB PostgreSQL Persistence: Schema, Transactions & Concurrency", () => {
  let sql: postgres.Sql | undefined;
  let sessionRepo: PostgresGameSessionRepository;
  let resultRepo: PostgresGameResultRepository;

  beforeAll(async () => {
    if (!testDbUrl) return;

    try {
      sql = postgres(testDbUrl, { max: 5, connect_timeout: 3 });
      await sql`SELECT 1`;
      await runGameMigrations(sql);
      sessionRepo = new PostgresGameSessionRepository(sql);
      resultRepo = new PostgresGameResultRepository(sql);
    } catch {
      // If DB is offline in CI/unit test run, skip gracefully
      if (sql) {
        await sql.end({ timeout: 1 });
        sql = undefined;
      }
    }
  });

  afterAll(async () => {
    if (sql) {
      await sql.end({ timeout: 2 });
    }
  });

  it("creates a game session in PostgreSQL and reads it back faithfully", async (ctx) => {
    if (!sql) {
      ctx.skip();
      return;
    }

    const sessionId = "00000000-0000-4000-8000-000000000001";
    const userId = "00000000-0000-4000-8000-000000000099";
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

  it("persists answers and enforces UNIQUE(session_id, item_id) constraint against duplicate scoring", async (ctx) => {
    if (!sql) {
      ctx.skip();
      return;
    }

    const sessionId = "00000000-0000-4000-8000-000000000002";
    const userId = "00000000-0000-4000-8000-000000000099";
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

    // Attempt to save duplicate answer for same item
    const duplicateAnswer: ServerGameAnswer = {
      itemId: "tarih-01#1",
      selectedIndex: 1, // different selection
      isCorrect: false,
      points: 0,
      comboAfter: 0,
      elapsedMs: 2600,
      answeredAt: new Date(),
      idempotencyKey: "idem-ans-001",
    };

    // ON CONFLICT (session_id, item_id) DO NOTHING should silently preserve original answer
    await sessionRepo.saveAnswer(sessionId, duplicateAnswer, "active");

    const loaded = await sessionRepo.findById(sessionId);
    expect(loaded?.answers.size).toBe(1);
    const recorded = loaded?.answers.get("tarih-01#1");
    expect(recorded?.isCorrect).toBe(true);
    expect(recorded?.points).toBe(100);
    expect(recorded?.selectedIndex).toBe(0);
  });

  it("handles concurrent parallel duplicate submissions cleanly (race condition protection)", async (ctx) => {
    if (!sql) {
      ctx.skip();
      return;
    }

    const sessionId = "00000000-0000-4000-8000-000000000003";
    const userId = "00000000-0000-4000-8000-000000000099";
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

    // Launch 5 parallel saves for the exact same session item
    const answer: ServerGameAnswer = {
      itemId: "tarih-01#2",
      selectedIndex: 0,
      isCorrect: true,
      points: 100,
      comboAfter: 1,
      elapsedMs: 1200,
      answeredAt: new Date(),
    };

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

  it("persists finalized game results and enforces UNIQUE(session_id)", async (ctx) => {
    if (!sql) {
      ctx.skip();
      return;
    }

    const sessionId = "00000000-0000-4000-8000-000000000004";
    const userId = "00000000-0000-4000-8000-000000000099";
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

    // Duplicate save
    await resultRepo.saveResult(result);

    const loadedResult = await resultRepo.findBySessionId(sessionId);
    expect(loadedResult).not.toBeNull();
    expect(loadedResult?.totalScore).toBe(2375);
    expect(loadedResult?.accuracy).toBe(100);

    const userResults = await resultRepo.findByUserId(userId);
    expect(userResults.length).toBeGreaterThanOrEqual(1);
    expect(userResults.find((r) => r.sessionId === sessionId)).toBeDefined();
  });

  it("Process restart resilience: recreating repositories against same DB restores full session state", async (ctx) => {
    if (!sql) {
      ctx.skip();
      return;
    }

    const sessionId = "00000000-0000-4000-8000-000000000005";
    const userId = "00000000-0000-4000-8000-000000000099";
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

    // Simulate new process / server restart by instantiating fresh repository instances
    const freshSessionRepo = new PostgresGameSessionRepository(sql);
    const loaded = await freshSessionRepo.findById(sessionId);

    expect(loaded).not.toBeNull();
    expect(loaded?.id).toBe(sessionId);
    expect(loaded?.answers.size).toBe(1);
    expect(loaded?.answers.get("tarih-01#1")?.points).toBe(100);
  });
});
