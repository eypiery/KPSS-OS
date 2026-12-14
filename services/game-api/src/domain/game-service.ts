/**
 * @fileoverview Domain Service orchestrator for KPSS-OS Game API.
 * Encapsulates game lifecycle, server-authoritative scoring, and idempotency guarantees.
 */

import { randomUUID } from "node:crypto";
import {
  createBadRequestError,
  createConflictError,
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
import type {
  FinalizationRecord,
  FinalizationSource,
  ServerGameSession,
  ServerGameAnswer,
  ServerGameResult,
} from "./types.js";
import { calculatePoints } from "./scoring.js";
import { assertCanAnswerSession } from "./state-machine.js";
import type { QuestionProvider } from "./question-provider.js";
import type {
  CommitFinalizationOutcome,
  FinalizationPlan,
  GameSessionRepository,
  GameResultRepository,
} from "./repository.js";
import {
  FINALIZABLE_STATUSES,
  USER_FINISH_FINALIZATION_VERSION,
  buildResult,
  computeEvidenceDigest,
  decideAgainstExisting,
  evidenceFromStoredAnswers,
  finalizationConflict,
  rescoreEvidence,
  scoreStoredAnswers,
  sessionNotFinalizable,
  FinalizationError,
  type FinalizeEvidence,
  type FinalizeGameSessionRequest,
  type FinalizeGameSessionResponse,
  type ScoredEvidence,
} from "./finalize.js";
import type { GameCoreReserveRealtimeSessionRequest } from "../../../../packages/contracts/src/game-reserve-realtime-session.js";
import {
  REALTIME_GAME_CALLER_ID,
  reserveRealtimeSession as reserveRealtimeSessionDomain,
  type ReserveRealtimeSessionOutcome,
} from "./reserve.js";
import { FinalizeMetrics } from "./finalize-metrics.js";
import {
  buildGameOutboxRow,
  buildGameSessionCompletedEnvelope,
  type GameEventLineage,
} from "../events/game-outbox.js";

const DEFAULT_SESSION_DURATION_MS = 30 * 60 * 1000; // 30 minutes

/** The idempotent replay of an already stored answer (the stored record wins over the request). */
function replayStoredAnswer(session: ServerGameSession, itemId: string): SubmitGameAnswerResponse {
  const existingAnswer = session.answers.get(itemId)!;
  const targetItem = session.items.find((i) => i.id === itemId)!;
  const allAnswers = Array.from(session.answers.values());
  const currentTotal = allAnswers.reduce((sum, a) => sum + a.points, 0);

  return {
    sessionId: session.id,
    itemId,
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
const DEFAULT_SESSION_ITEM_COUNT = 10;

/** Optional 4th constructor argument (W11-G); the 3-argument constructor stays valid. */
export interface GameDomainServiceOptions {
  /** The game-api-local duplicate counter (default: a fresh one). */
  finalizeMetrics?: FinalizeMetrics;
  /** Commit clock (default `new Date()`). */
  clock?: () => Date;
}

/** Inputs of one finalization, independent of the entry point. */
interface FinalizeAttempt {
  sessionId: string;
  finalizationVersion: number;
  source: FinalizationSource;
  callerId?: string;
  /** The digest the caller's evidence hashes to (compared against a committed finalization). */
  evidenceDigest: string;
  /** Scores the locked session state; may throw `EVIDENCE_INVALID`. Returns the evidence actually committed. */
  score: (session: ServerGameSession, committedAt: Date) => { evidence: FinalizeEvidence; scored: ScoredEvidence };
  lineage?: GameEventLineage;
  requestId?: string;
}

type FinalizeOutcome =
  | { status: "COMMITTED"; finalization: FinalizationRecord; result: ServerGameResult }
  | { status: "ALREADY_COMMITTED"; finalizationVersion: number | null; evidenceDigest: string | null; result: ServerGameResult };

export class GameDomainService {
  public readonly finalizeMetrics: FinalizeMetrics;
  private readonly clock: () => Date;

  constructor(
    private readonly sessionRepo: GameSessionRepository,
    private readonly resultRepo: GameResultRepository,
    private readonly questionProvider: QuestionProvider,
    options?: GameDomainServiceOptions
  ) {
    this.finalizeMetrics = options?.finalizeMetrics ?? new FinalizeMetrics();
    this.clock = options?.clock ?? (() => new Date());
  }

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
      authority: "user",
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
   * W12-G — route-level and domain-level single-owner guard (D-W12-4):
   * rejects user `/answers` and `/finish` on a `realtime`-owned session with 409 `SESSION_NOT_FINALIZABLE`
   * before any write or finalization logic executes.
   */
  public async assertUserRouteAllowed(
    userId: string,
    sessionId: string,
    requestId?: string
  ): Promise<void> {
    const session = await this.sessionRepo.findById(sessionId);
    if (!session) {
      throw createNotFoundError(`Game session '${sessionId}' not found`, requestId);
    }
    if (session.userId !== userId) {
      throw createForbiddenError("Cannot access another user's session", requestId);
    }
    if ((session.authority ?? "user") === "realtime") {
      throw new FinalizationError({
        finalizeCode: "SESSION_NOT_FINALIZABLE",
        message: "Realtime-owned session cannot be modified or finished via user routes.",
        requestId,
      });
    }
  }

  /**
   * W12-G — `game-core.reserve-realtime-session` v1 (D-W12-5).
   */
  public async reserveRealtimeSession(
    userId: string,
    request: GameCoreReserveRealtimeSessionRequest,
    requestId?: string
  ): Promise<ReserveRealtimeSessionOutcome> {
    return reserveRealtimeSessionDomain({
      userId,
      request,
      sessionRepo: this.sessionRepo,
      questionProvider: this.questionProvider,
      clock: this.clock,
      requestId,
    });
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
    if ((session.authority ?? "user") === "realtime") {
      throw new FinalizationError({
        finalizeCode: "SESSION_NOT_FINALIZABLE",
        message: "Realtime-owned session cannot accept answers via user routes.",
        requestId,
      });
    }

    // Idempotency: If this item was already answered, return existing answer record
    if (session.answers.has(request.itemId)) {
      return replayStoredAnswer(session, request.itemId);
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

    // W11-G: decided under the session lock. A finalization (or a concurrent final answer) that committed after the
    // pre-read above closes the session: the late answer is refused and nothing is written (D-W11-13).
    const saved = await this.sessionRepo.saveAnswer(sessionId, answerRecord, nextStatus);
    if (saved === "closed") {
      throw createConflictError("Cannot answer questions in a completed session", requestId);
    }
    if (saved === "duplicate") {
      // A concurrent answer for the same item won: replay the stored one (first answer wins).
      const current = await this.sessionRepo.findById(sessionId);
      if (!current || !current.answers.has(request.itemId)) {
        throw createConflictError(`Item '${request.itemId}' has already been answered in this session`, requestId);
      }
      return replayStoredAnswer(current, request.itemId);
    }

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
   *
   * W11-G: user `/finish` is `FinalizeGameSession` with `source: "user-finish"`, version 1 and the evidence built from
   * the stored answers (repository order). It is one transaction (finalization + result + session completion + outbox
   * row) and idempotent: a replay returns the committed result unchanged. The response shape and the score are the
   * pre-Wave-11 ones (`summarizeSession` over the stored, server-computed answers).
   */
  public async finishSession(
    userId: string,
    sessionId: string,
    requestId?: string,
    lineage?: GameEventLineage
  ): Promise<FinishGameSessionResponse> {
    const session = await this.sessionRepo.findById(sessionId);
    if (!session) {
      throw createNotFoundError(`Game session '${sessionId}' not found`, requestId);
    }

    if (session.userId !== userId) {
      throw createForbiddenError("Cannot finish another user's session", requestId);
    }
    if ((session.authority ?? "user") === "realtime") {
      throw new FinalizationError({
        finalizeCode: "SESSION_NOT_FINALIZABLE",
        message: "Realtime-owned session cannot be finished via user routes.",
        requestId,
      });
    }

    const outcome = await this.finalize({
      sessionId,
      finalizationVersion: USER_FINISH_FINALIZATION_VERSION,
      source: "user-finish",
      evidenceDigest: computeEvidenceDigest(evidenceFromStoredAnswers(session)),
      score: (locked) => ({ evidence: evidenceFromStoredAnswers(locked), scored: scoreStoredAnswers(locked) }),
      lineage,
      requestId,
      legacyResultIsReplay: true,
    });

    return {
      sessionId,
      status: "completed",
      result: outcome.result,
      completedAt: outcome.result.createdAt,
    };
  }

  /**
   * W11-G — the directed `game-core.finalize-session` v1 command (service path, `source: "realtime-game"`): the
   * server re-scores the evidence in evidence order against the session's stored items.
   */
  public async finalizeSessionCommand(
    request: FinalizeGameSessionRequest,
    requestId?: string,
    lineage?: GameEventLineage,
    callerId: string = REALTIME_GAME_CALLER_ID
  ): Promise<FinalizeGameSessionResponse> {
    const evidenceDigest = computeEvidenceDigest(request.evidence);
    const outcome = await this.finalize({
      sessionId: request.sessionId,
      finalizationVersion: request.finalizationVersion,
      source: request.source,
      callerId,
      evidenceDigest,
      score: (locked, committedAt) => ({
        evidence: request.evidence,
        scored: rescoreEvidence(locked, request.evidence, committedAt, requestId),
      }),
      lineage,
      requestId,
      legacyResultIsReplay: false,
    });

    if (outcome.status === "COMMITTED") {
      return {
        sessionId: request.sessionId,
        finalizationVersion: outcome.finalization.finalizationVersion,
        status: "COMMITTED",
        evidenceDigest: outcome.finalization.evidenceDigest,
        result: outcome.result,
      };
    }
    return {
      sessionId: request.sessionId,
      finalizationVersion: outcome.finalizationVersion ?? request.finalizationVersion,
      status: "ALREADY_COMMITTED",
      evidenceDigest: outcome.evidenceDigest ?? evidenceDigest,
      result: outcome.result,
    };
  }

  /** The shared decision table of D-W11-13 around one `commitFinalization` transaction. */
  private async finalize(attempt: FinalizeAttempt & { legacyResultIsReplay: boolean }): Promise<FinalizeOutcome> {
    const plan = (session: ServerGameSession): FinalizationPlan => {
      if (!FINALIZABLE_STATUSES.has(session.status)) {
        throw sessionNotFinalizable(session.status, attempt.requestId);
      }
      const authority = session.authority ?? "user";
      if (attempt.source === "realtime-game") {
        if (authority !== "realtime") {
          throw sessionNotFinalizable(`authority:${authority}`, attempt.requestId);
        }
        if (attempt.callerId !== REALTIME_GAME_CALLER_ID) {
          throw createForbiddenError(
            "Only realtime-game caller may finalize a realtime session.",
            attempt.requestId
          );
        }
      } else if (authority !== "user") {
        throw sessionNotFinalizable(`authority:${authority}`, attempt.requestId);
      }
      const committedAt = this.clock();
      const { evidence, scored } = attempt.score(session, committedAt);
      const finalization: FinalizationRecord = {
        sessionId: session.id,
        finalizationVersion: attempt.finalizationVersion,
        evidenceDigest: computeEvidenceDigest(evidence),
        source: attempt.source,
        committedAt,
      };
      const result = buildResult(session, scored, committedAt);
      const envelope = buildGameSessionCompletedEnvelope({ finalization, result, lineage: attempt.lineage });
      return { finalization, result, outbox: buildGameOutboxRow(envelope, committedAt) };
    };

    const outcome: CommitFinalizationOutcome = await this.sessionRepo.commitFinalization({
      sessionId: attempt.sessionId,
      resultRepo: this.resultRepo,
      plan,
    });

    switch (outcome.kind) {
      case "committed":
        return { status: "COMMITTED", finalization: outcome.finalization, result: outcome.result };
      case "existing": {
        const decision = decideAgainstExisting(
          outcome.finalization,
          attempt.finalizationVersion,
          attempt.evidenceDigest
        );
        if (decision.kind === "conflict" || !outcome.result) {
          this.finalizeMetrics.increment("conflict");
          throw finalizationConflict(outcome.finalization.finalizationVersion, attempt.requestId);
        }
        this.finalizeMetrics.increment("replay");
        return {
          status: "ALREADY_COMMITTED",
          finalizationVersion: outcome.finalization.finalizationVersion,
          evidenceDigest: outcome.finalization.evidenceDigest,
          result: outcome.result,
        };
      }
      case "legacy-result":
        if (attempt.legacyResultIsReplay) {
          return { status: "ALREADY_COMMITTED", finalizationVersion: null, evidenceDigest: null, result: outcome.result };
        }
        this.finalizeMetrics.increment("conflict");
        throw finalizationConflict(null, attempt.requestId);
      case "not-found":
        throw new FinalizationError({
          finalizeCode: "SESSION_NOT_FOUND",
          message: `Game session '${attempt.sessionId}' not found`,
          requestId: attempt.requestId,
        });
    }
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
