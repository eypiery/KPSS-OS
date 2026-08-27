/**
 * @fileoverview Domain Service orchestrator for KPSS-OS Game API.
 * Encapsulates game lifecycle, server-authoritative scoring, and idempotency guarantees.
 */

import { randomUUID } from "node:crypto";
import {
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
  type StartGameSessionRequest,
  type StartGameSessionResponse,
  type SubmitGameAnswerRequest,
  type SubmitGameAnswerResponse,
  type FinishGameSessionResponse,
  type GetGameSessionResponse,
  type GameSessionItemDto,
  type GameResultDto,
} from "@kpss/contracts";
import type { ServerGameSession, ServerGameAnswer, ServerGameResult } from "./types.js";
import { calculatePoints, summarizeSession } from "./scoring.js";
import { assertCanAnswerSession } from "./state-machine.js";
import type { QuestionProvider } from "./question-provider.js";
import type { GameSessionRepository, GameResultRepository } from "./repository.js";

const DEFAULT_SESSION_DURATION_MS = 30 * 60 * 1000; // 30 minutes
const DEFAULT_SESSION_ITEM_COUNT = 10;

export class GameDomainService {
  constructor(
    private readonly sessionRepo: GameSessionRepository,
    private readonly resultRepo: GameResultRepository,
    private readonly questionProvider: QuestionProvider
  ) {}

  /**
   * Starts a new game session with a verified user identity.
   */
  public async startSession(
    userId: string,
    request: StartGameSessionRequest,
    requestId?: string
  ): Promise<StartGameSessionResponse> {
    if (!userId || typeof userId !== "string" || userId.trim().length === 0) {
      throw createForbiddenError("Authenticated user ID required", requestId);
    }

    const mode = request.mode ?? "hizli-tur";
    const scope = request.scope ?? { mode: "karisik" };

    const availableCount = await this.questionProvider.countAvailableQuestions(scope);
    if (availableCount < DEFAULT_SESSION_ITEM_COUNT) {
      throw createBadRequestError(
        `Insufficient questions in selected scope (${availableCount}/${DEFAULT_SESSION_ITEM_COUNT})`,
        requestId
      );
    }

    const items = await this.questionProvider.getQuestionsForScope(
      scope,
      DEFAULT_SESSION_ITEM_COUNT
    );

    const now = new Date();
    const sessionId = randomUUID();
    const expiresAt = new Date(now.getTime() + DEFAULT_SESSION_DURATION_MS);

    let scopeLabel = "Karışık Soru Turu";
    if (scope.mode === "ders") {
      scopeLabel = `${scope.subjectSlug.toUpperCase()} Turu`;
    } else if (scope.mode === "konu") {
      scopeLabel = `${scope.topicSlug} Turu`;
    }

    const session: ServerGameSession = {
      id: sessionId,
      userId,
      mode,
      scope,
      scopeLabel,
      status: "active",
      items,
      answers: new Map(),
      createdAt: now,
      expiresAt,
      idempotencyKeys: new Set(),
    };

    if (request.idempotencyKey) {
      session.idempotencyKeys.add(request.idempotencyKey);
    }

    await this.sessionRepo.create(session);

    // SECURITY: Map to sanitized client items without leaking correctIndex or answers
    const clientItems: GameSessionItemDto[] = items.map((item) => ({
      itemId: item.id,
      questionId: item.questionId,
      subjectSlug: item.subjectSlug,
      subjectLabel: item.subjectLabel,
      topicSlug: item.topicSlug,
      topicTitle: item.topicTitle,
      sectionTitle: item.sectionTitle,
      prompt: item.prompt,
      options: [...item.options],
      shape: item.shape,
      timeLimitMs: item.timeLimitMs,
      href: item.href,
    }));

    return {
      sessionId,
      status: "active",
      mode,
      scope,
      scopeLabel,
      itemCount: clientItems.length,
      items: clientItems,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };
  }

  /**
   * Submits an answer for a specific question in a session.
   * Server calculates correctness and awards score.
   */
  public async submitAnswer(
    userId: string,
    sessionId: string,
    request: SubmitGameAnswerRequest,
    requestId?: string
  ): Promise<SubmitGameAnswerResponse> {
    const session = await this.sessionRepo.findById(sessionId);
    if (!session) {
      throw createNotFoundError(`Game session '${sessionId}' not found`, requestId);
    }

    if (session.userId !== userId) {
      throw createForbiddenError("Cannot submit answer to another user's session", requestId);
    }

    // Idempotency: If this item was already answered, return existing answer record
    if (session.answers.has(request.itemId)) {
      const existingAnswer = session.answers.get(request.itemId)!;
      const targetItem = session.items.find((i) => i.id === request.itemId)!;
      const allAnswers = Array.from(session.answers.values());
      const currentTotal = allAnswers.reduce((sum, a) => sum + a.points, 0);

      return {
        sessionId,
        itemId: request.itemId,
        isCorrect: existingAnswer.isCorrect,
        correctIndex: targetItem.correctIndex,
        explanation: targetItem.explanation,
        pointsAwarded: existingAnswer.points,
        comboAfter: existingAnswer.comboAfter,
        currentTotalScore: currentTotal,
        answeredCount: session.answers.size,
        totalCount: session.items.length,
        isSessionFinished: session.answers.size === session.items.length,
      };
    }

    // Validate lifecycle and question existence
    assertCanAnswerSession(session, request.itemId, requestId);

    const targetItem = session.items.find((i) => i.id === request.itemId)!;
    const isCorrect =
      request.selectedIndex !== null && request.selectedIndex === targetItem.correctIndex;

    // Calculate current combo
    const existingAnswers = Array.from(session.answers.values());
    const lastAnswer = existingAnswers.length > 0 ? existingAnswers[existingAnswers.length - 1] : null;
    const previousCombo = lastAnswer && lastAnswer.isCorrect ? lastAnswer.comboAfter : 0;
    const comboAfter = isCorrect ? previousCombo + 1 : 0;

    const pointsAwarded = calculatePoints(isCorrect, comboAfter);

    const answerRecord: ServerGameAnswer = {
      itemId: request.itemId,
      selectedIndex: request.selectedIndex,
      isCorrect,
      points: pointsAwarded,
      comboAfter,
      elapsedMs: Math.max(0, request.elapsedMs),
      answeredAt: new Date(),
      idempotencyKey: request.idempotencyKey,
    };

    const isAllAnswered = session.answers.size + 1 >= session.items.length;
    const nextStatus = isAllAnswered ? "completed" : "active";

    await this.sessionRepo.saveAnswer(sessionId, answerRecord, nextStatus);

    const updatedAnswers = [...existingAnswers, answerRecord];
    const currentTotalScore = updatedAnswers.reduce((sum, a) => sum + a.points, 0);

    return {
      sessionId,
      itemId: request.itemId,
      isCorrect,
      correctIndex: targetItem.correctIndex,
      explanation: targetItem.explanation,
      pointsAwarded,
      comboAfter,
      currentTotalScore,
      answeredCount: updatedAnswers.length,
      totalCount: session.items.length,
      isSessionFinished: isAllAnswered,
    };
  }

  /**
   * Concludes a game session and freezes authoritative result metrics.
   */
  public async finishSession(
    userId: string,
    sessionId: string,
    requestId?: string
  ): Promise<FinishGameSessionResponse> {
    const session = await this.sessionRepo.findById(sessionId);
    if (!session) {
      throw createNotFoundError(`Game session '${sessionId}' not found`, requestId);
    }

    if (session.userId !== userId) {
      throw createForbiddenError("Cannot finish another user's session", requestId);
    }

    // Idempotent: If already finalized, return existing result
    const existingResult = await this.resultRepo.findBySessionId(sessionId);
    if (existingResult) {
      return {
        sessionId,
        status: "completed",
        result: existingResult,
        completedAt: existingResult.createdAt,
      };
    }

    const answers = Array.from(session.answers.values());
    const totalDurationMs = answers.reduce((sum, a) => sum + a.elapsedMs, 0);
    const summary = summarizeSession(answers, session.items.length);
    const completedAt = new Date();

    const result: ServerGameResult = {
      sessionId,
      userId,
      mode: session.mode,
      scope: session.scope,
      correctCount: summary.correctCount,
      wrongCount: summary.wrongCount,
      accuracy: summary.accuracy,
      bestCombo: summary.bestCombo,
      basePoints: summary.basePoints,
      comboPoints: summary.comboPoints,
      perfectBonus: summary.perfectBonus,
      totalScore: summary.totalScore,
      isPerfect: summary.isPerfect,
      durationMs: totalDurationMs,
      createdAt: completedAt.toISOString(),
    };

    await this.resultRepo.saveResult(result);
    await this.sessionRepo.finalizeSession(sessionId, result, completedAt);

    return {
      sessionId,
      status: "completed",
      result,
      completedAt: completedAt.toISOString(),
    };
  }

  /**
   * Retrieves active or completed game session details.
   */
  public async getSession(
    userId: string,
    sessionId: string,
    requestId?: string
  ): Promise<GetGameSessionResponse> {
    const session = await this.sessionRepo.findById(sessionId);
    if (!session) {
      throw createNotFoundError(`Game session '${sessionId}' not found`, requestId);
    }

    if (session.userId !== userId) {
      throw createForbiddenError("Cannot access another user's session", requestId);
    }

    const answers = Array.from(session.answers.values());
    const currentScore = answers.reduce((sum, a) => sum + a.points, 0);
    const lastAnswer = answers.length > 0 ? answers[answers.length - 1] : null;
    const currentCombo = lastAnswer && lastAnswer.isCorrect ? lastAnswer.comboAfter : 0;

    let resultDto: GameResultDto | undefined;
    if (session.status === "completed") {
      const result = await this.resultRepo.findBySessionId(sessionId);
      if (result) {
        resultDto = result;
      }
    }

    return {
      sessionId,
      status: session.status,
      mode: session.mode,
      scope: session.scope,
      scopeLabel: session.scopeLabel,
      answeredCount: answers.length,
      totalCount: session.items.length,
      currentScore,
      currentCombo,
      result: resultDto,
      createdAt: session.createdAt.toISOString(),
      completedAt: session.completedAt?.toISOString(),
    };
  }
}
