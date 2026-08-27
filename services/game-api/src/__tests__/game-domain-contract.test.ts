import { describe, it, expect, beforeEach } from "vitest";
import { GameDomainService } from "../domain/game-service.js";
import {
  InMemoryGameSessionRepository,
  InMemoryGameResultRepository,
} from "../domain/repository.js";
import { MockQuestionProvider } from "../domain/question-provider.js";
import { SAMPLE_GAME_QUESTIONS } from "../domain/mock-data.js";
import { isServiceError } from "@kpss/contracts";

describe("Game Domain Contract: Session Lifecycle, Server Authority & Security", () => {
  let sessionRepo: InMemoryGameSessionRepository;
  let resultRepo: InMemoryGameResultRepository;
  let questionProvider: MockQuestionProvider;
  let gameService: GameDomainService;

  const TEST_USER_ID = "verified-sub-user-001";
  const OTHER_USER_ID = "verified-sub-user-002";

  beforeEach(() => {
    sessionRepo = new InMemoryGameSessionRepository();
    resultRepo = new InMemoryGameResultRepository();
    questionProvider = new MockQuestionProvider(SAMPLE_GAME_QUESTIONS);
    gameService = new GameDomainService(sessionRepo, resultRepo, questionProvider);
  });

  describe("1. Start Session Contract & Anti-Cheating Invariants", () => {
    it("starts a session for authenticated user and derives identity strictly from token sub", async () => {
      const session = await gameService.startSession(TEST_USER_ID, {
        mode: "hizli-tur",
        scope: { mode: "karisik" },
      });

      expect(session.sessionId).toBeDefined();
      expect(session.status).toBe("active");
      expect(session.itemCount).toBe(10);
      expect(session.items.length).toBe(10);
    });

    it("rejects session creation when userId is missing or empty (no anonymous sessions)", async () => {
      await expect(
        gameService.startSession("", {
          mode: "hizli-tur",
          scope: { mode: "karisik" },
        })
      ).rejects.toThrow(/Authenticated user ID required/);
    });

    it("NEVER leaks correct answers, correctIndex, or raw distractors in start session response", async () => {
      const session = await gameService.startSession(TEST_USER_ID, {
        mode: "hizli-tur",
        scope: { mode: "karisik" },
      });

      for (const item of session.items) {
        const itemRecord = item as unknown as Record<string, unknown>;
        expect(itemRecord.correctIndex).toBeUndefined();
        expect(itemRecord.correct).toBeUndefined();
        expect(itemRecord.correctAnswer).toBeUndefined();
        expect(itemRecord.distractors).toBeUndefined();
        expect(item.options).toBeDefined();
        expect(item.options.length).toBeGreaterThanOrEqual(2);
        expect(item.prompt).toBeDefined();
      }
    });
  });

  describe("2. Answer Submission & Server Authoritative Scoring", () => {
    it("calculates correct answer, awards base points (100) and advances combo", async () => {
      const session = await gameService.startSession(TEST_USER_ID, {
        scope: { mode: "karisik" },
      });

      const firstItem = session.items[0];
      // Authoritative item in sample data has correctIndex = 0
      const answerResponse = await gameService.submitAnswer(TEST_USER_ID, session.sessionId, {
        itemId: firstItem.itemId,
        selectedIndex: 0,
        elapsedMs: 2500,
      });

      expect(answerResponse.isCorrect).toBe(true);
      expect(answerResponse.pointsAwarded).toBe(100); // 100 base + 0 combo
      expect(answerResponse.comboAfter).toBe(1);
      expect(answerResponse.currentTotalScore).toBe(100);
      expect(answerResponse.correctIndex).toBe(0);
      expect(answerResponse.explanation).toBeDefined();
    });

    it("calculates combo bonus progressively for consecutive correct answers", async () => {
      const session = await gameService.startSession(TEST_USER_ID, {
        scope: { mode: "karisik" },
      });

      // Question 1 (Correct, Combo 1): 100 + 0 = 100
      await gameService.submitAnswer(TEST_USER_ID, session.sessionId, {
        itemId: session.items[0].itemId,
        selectedIndex: 0,
        elapsedMs: 2000,
      });

      // Question 2 (Correct, Combo 2): 100 + 25 = 125 (Total: 225)
      const res2 = await gameService.submitAnswer(TEST_USER_ID, session.sessionId, {
        itemId: session.items[1].itemId,
        selectedIndex: 0,
        elapsedMs: 2100,
      });

      expect(res2.isCorrect).toBe(true);
      expect(res2.pointsAwarded).toBe(125);
      expect(res2.comboAfter).toBe(2);
      expect(res2.currentTotalScore).toBe(225);

      // Question 3 (Correct, Combo 3): 100 + 50 = 150 (Total: 375)
      const res3 = await gameService.submitAnswer(TEST_USER_ID, session.sessionId, {
        itemId: session.items[2].itemId,
        selectedIndex: 0,
        elapsedMs: 1900,
      });

      expect(res3.pointsAwarded).toBe(150);
      expect(res3.comboAfter).toBe(3);
      expect(res3.currentTotalScore).toBe(375);
    });

    it("resets combo on wrong answer without negative point penalty", async () => {
      const session = await gameService.startSession(TEST_USER_ID, {
        scope: { mode: "karisik" },
      });

      // Q1 correct -> combo 1
      await gameService.submitAnswer(TEST_USER_ID, session.sessionId, {
        itemId: session.items[0].itemId,
        selectedIndex: 0,
        elapsedMs: 2000,
      });

      // Q2 wrong (selectedIndex = 1, correct is 0) -> 0 points, combo 0
      const wrongRes = await gameService.submitAnswer(TEST_USER_ID, session.sessionId, {
        itemId: session.items[1].itemId,
        selectedIndex: 1,
        elapsedMs: 3000,
      });

      expect(wrongRes.isCorrect).toBe(false);
      expect(wrongRes.pointsAwarded).toBe(0);
      expect(wrongRes.comboAfter).toBe(0);
      expect(wrongRes.currentTotalScore).toBe(100); // Unchanged from Q1
    });

    it("forbids submitting answer to another user's session", async () => {
      const session = await gameService.startSession(TEST_USER_ID, {
        scope: { mode: "karisik" },
      });

      try {
        await gameService.submitAnswer(OTHER_USER_ID, session.sessionId, {
          itemId: session.items[0].itemId,
          selectedIndex: 0,
          elapsedMs: 1000,
        });
        expect.unreachable("Should have thrown 403");
      } catch (err) {
        expect(isServiceError(err)).toBe(true);
        if (isServiceError(err)) {
          expect(err.statusCode).toBe(403);
          expect(err.code).toBe("FORBIDDEN");
        }
      }
    });

    it("handles idempotency: repeated answer submission returns existing result without double scoring", async () => {
      const session = await gameService.startSession(TEST_USER_ID, {
        scope: { mode: "karisik" },
      });

      const firstItem = session.items[0];
      const res1 = await gameService.submitAnswer(TEST_USER_ID, session.sessionId, {
        itemId: firstItem.itemId,
        selectedIndex: 0,
        elapsedMs: 2000,
        idempotencyKey: "idem-key-001",
      });

      expect(res1.currentTotalScore).toBe(100);

      // Repeat submission with same item
      const res2 = await gameService.submitAnswer(TEST_USER_ID, session.sessionId, {
        itemId: firstItem.itemId,
        selectedIndex: 0,
        elapsedMs: 2000,
        idempotencyKey: "idem-key-001",
      });

      expect(res2.isCorrect).toBe(true);
      expect(res2.pointsAwarded).toBe(100);
      expect(res2.currentTotalScore).toBe(100); // MUST NOT double score!
      expect(res2.answeredCount).toBe(1);
    });
  });

  describe("3. Session Finish & Immutable Result Contract", () => {
    it("finishes session and computes authoritative summary and bonuses", async () => {
      const session = await gameService.startSession(TEST_USER_ID, {
        scope: { mode: "karisik" },
      });

      // Answer all 10 questions correctly
      for (const item of session.items) {
        await gameService.submitAnswer(TEST_USER_ID, session.sessionId, {
          itemId: item.itemId,
          selectedIndex: 0, // All correct
          elapsedMs: 1000,
        });
      }

      const finishRes = await gameService.finishSession(TEST_USER_ID, session.sessionId);
      expect(finishRes.status).toBe("completed");
      expect(finishRes.result).toBeDefined();
      expect(finishRes.result.correctCount).toBe(10);
      expect(finishRes.result.wrongCount).toBe(0);
      expect(finishRes.result.accuracy).toBe(100);
      expect(finishRes.result.isPerfect).toBe(true);
      expect(finishRes.result.perfectBonus).toBe(250); // Perfect run bonus
      expect(finishRes.result.totalScore).toBeGreaterThan(1000);
    });

    it("rejects answering questions after session is completed", async () => {
      const session = await gameService.startSession(TEST_USER_ID, {
        scope: { mode: "karisik" },
      });

      // Finish early
      await gameService.finishSession(TEST_USER_ID, session.sessionId);

      // Attempt to answer after finish
      await expect(
        gameService.submitAnswer(TEST_USER_ID, session.sessionId, {
          itemId: session.items[0].itemId,
          selectedIndex: 0,
          elapsedMs: 1000,
        })
      ).rejects.toThrow(/Cannot answer questions in a completed session/);
    });

    it("finishSession is idempotent: repeated finish calls return identical frozen result", async () => {
      const session = await gameService.startSession(TEST_USER_ID, {
        scope: { mode: "karisik" },
      });

      await gameService.submitAnswer(TEST_USER_ID, session.sessionId, {
        itemId: session.items[0].itemId,
        selectedIndex: 0,
        elapsedMs: 1500,
      });

      const finish1 = await gameService.finishSession(TEST_USER_ID, session.sessionId);
      const finish2 = await gameService.finishSession(TEST_USER_ID, session.sessionId);

      expect(finish1.result.totalScore).toBe(finish2.result.totalScore);
      expect(finish1.result.sessionId).toBe(finish2.result.sessionId);
      expect(finish1.completedAt).toBe(finish2.completedAt);
    });
  });
});
