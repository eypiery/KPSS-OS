/**
 * @fileoverview W12-G — `game-core.reserve-realtime-session` v1 domain logic (WAVE12_EXECUTION_BRIEF §2 D-W12-4/5).
 *
 * Directed, idempotent command reserving a realtime-owned (`authority = 'realtime'`) game session:
 *   - Caller identity must be `realtime-game` (verified at route);
 *   - User identity is derived strictly from the forwarded user Bearer token's verified `sub` (§RT14);
 *   - Idempotent on `(userId, reserveRequestId)`: first success returns `created: true` (HTTP 201),
 *     identical `(mode, scope)` replay returns `created: false` (HTTP 200) with the stored projection,
 *     and conflicting `(mode, scope)` throws `RESERVE_CONFLICT` (HTTP 409);
 *   - Projection returns items with answer keys ONLY inside `serverAnswerKey` (`x-visibility: server-only`).
 */

import { randomUUID } from "node:crypto";
import {
  ServiceError,
  createForbiddenError,
  type ErrorCode,
  type GameScope,
} from "@kpss/contracts";
import { toGameCoreFinalizeScope } from "../../../../packages/contracts/src/game-finalize-session.js";
import {
  GAME_CORE_RESERVE_REALTIME_SESSION_FAILURE_CODES,
  isGameCoreReserveRealtimeSessionRequest,
  type GameCoreReserveRealtimeSessionFailure,
  type GameCoreReserveRealtimeSessionFailureCode,
  type GameCoreReserveRealtimeSessionItem,
  type GameCoreReserveRealtimeSessionRequest,
  type GameCoreReserveRealtimeSessionResponse,
} from "../../../../packages/contracts/src/game-reserve-realtime-session.js";
import type { QuestionProvider } from "./question-provider.js";
import type { GameSessionRepository } from "./repository.js";
import type { ServerGameSession } from "./types.js";

export const RESERVE_SESSION_COMMAND = "game-core.reserve-realtime-session" as const;
export const RESERVE_SESSION_COMMAND_VERSION = 1 as const;
export const REALTIME_GAME_CALLER_ID = "realtime-game" as const;

export const DEFAULT_RESERVE_ITEM_COUNT = 10 as const;
export const DEFAULT_RESERVE_SESSION_DURATION_MS = 30 * 60 * 1000;

export type SessionAuthority = "user" | "realtime";

export type ReserveCapableSession = ServerGameSession & {
  authority?: SessionAuthority;
  reserveRequestId?: string;
};

export type ReserveSessionPersistenceOutcome =
  | { kind: "created"; session: ReserveCapableSession }
  | { kind: "existing"; session: ReserveCapableSession };

export interface ReserveSessionRepositoryPort extends GameSessionRepository {
  findByReserveRequestId(userId: string, reserveRequestId: string): Promise<ReserveCapableSession | null>;
  reserveSession(session: ReserveCapableSession): Promise<ReserveSessionPersistenceOutcome>;
}

export const RESERVE_ERROR_CODES = GAME_CORE_RESERVE_REALTIME_SESSION_FAILURE_CODES;
export type ReserveErrorCode = GameCoreReserveRealtimeSessionFailureCode;

/**
 * Typed failure for `game-core.reserve-realtime-session` v1. Mirrors `FinalizationError` (`error.failure` +
 * `error.details[0].code`).
 */
export class ReserveError extends ServiceError {
  public readonly reserveCode: ReserveErrorCode;

  constructor(options: { reserveCode: ReserveErrorCode; message: string; requestId?: string }) {
    const mapping: Record<ReserveErrorCode, { code: ErrorCode; statusCode: number }> = {
      RESERVE_CONFLICT: { code: "CONFLICT", statusCode: 409 },
      RESERVE_INVALID: { code: "BAD_REQUEST", statusCode: 400 },
      INSUFFICIENT_QUESTIONS: { code: "BAD_REQUEST", statusCode: 400 },
    };
    super({
      ...mapping[options.reserveCode],
      message: options.message,
      details: [{ code: options.reserveCode, message: options.message }],
      requestId: options.requestId,
    });
    Object.setPrototypeOf(this, ReserveError.prototype);
    this.reserveCode = options.reserveCode;
  }

  public failure(): GameCoreReserveRealtimeSessionFailure {
    return {
      code: this.reserveCode,
      message: this.message,
    };
  }

  public override toJSON(): ReturnType<ServiceError["toJSON"]> {
    const base = super.toJSON();
    return { ...base, error: { ...base.error, failure: this.failure() } } as ReturnType<ServiceError["toJSON"]>;
  }
}

export function reserveInvalid(message: string, requestId?: string): ReserveError {
  return new ReserveError({ reserveCode: "RESERVE_INVALID", message, requestId });
}

export function reserveConflict(message: string, requestId?: string): ReserveError {
  return new ReserveError({ reserveCode: "RESERVE_CONFLICT", message, requestId });
}

export function insufficientQuestions(message: string, requestId?: string): ReserveError {
  return new ReserveError({ reserveCode: "INSUFFICIENT_QUESTIONS", message, requestId });
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Parses and strictly validates the closed `gameCore.reserveRealtimeSession` v1 body.
 * Rejects any body containing `userId`, missing `reserveRequestId`, or extra fields with 400 `RESERVE_INVALID`.
 */
export function parseReserveCommand(raw: unknown, requestId?: string): GameCoreReserveRealtimeSessionRequest {
  if (!isRecord(raw)) {
    throw reserveInvalid("Reserve command body must be a JSON object.", requestId);
  }
  if (Object.prototype.hasOwnProperty.call(raw, "userId")) {
    throw reserveInvalid("Reserve command body must not carry userId; identity comes from Bearer sub.", requestId);
  }
  if (!isGameCoreReserveRealtimeSessionRequest(raw)) {
    throw reserveInvalid(
      "Reserve command body must contain exactly reserveRequestId (UUID), mode ('hizli-tur'), and valid scope.",
      requestId
    );
  }
  return {
    reserveRequestId: raw.reserveRequestId,
    mode: raw.mode,
    scope: { ...raw.scope },
  };
}

export function scopeLabelFor(scope: GameScope): string {
  if (scope.mode === "ders") {
    return `${scope.subjectSlug.toUpperCase()} Turu`;
  }
  if (scope.mode === "konu") {
    return `${scope.topicSlug} Turu`;
  }
  return "Karışık Soru Turu";
}

function scopesEqual(a: GameScope, b: GameScope): boolean {
  if (a.mode !== b.mode) return false;
  if (a.mode === "karisik" && b.mode === "karisik") return true;
  if (a.mode === "ders" && b.mode === "ders") return a.subjectSlug === b.subjectSlug;
  if (a.mode === "konu" && b.mode === "konu") {
    return a.subjectSlug === b.subjectSlug && a.topicSlug === b.topicSlug;
  }
  return false;
}

export function sameReserveParameters(
  existing: Pick<ServerGameSession, "mode" | "scope">,
  request: GameCoreReserveRealtimeSessionRequest
): boolean {
  if (existing.mode !== request.mode) return false;
  const projected = toGameCoreFinalizeScope(existing.scope);
  if (!projected) return false;
  return scopesEqual(projected, request.scope);
}

/**
 * Projects a stored `realtime` session onto the closed `GameCoreReserveRealtimeSessionResponse` contract.
 * Answer keys appear ONLY under `serverAnswerKey` (`x-visibility: server-only`).
 */
export function toReserveProjection(session: ServerGameSession): GameCoreReserveRealtimeSessionResponse {
  const scope = toGameCoreFinalizeScope(session.scope);
  if (session.mode !== "hizli-tur" || scope === null) {
    throw reserveInvalid("Stored session mode or scope cannot be represented in reserve response.");
  }
  const items: GameCoreReserveRealtimeSessionItem[] = session.items.map((item) => ({
    itemId: item.id,
    ...(item.questionId !== undefined ? { questionId: item.questionId } : {}),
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
    serverAnswerKey: {
      correctIndex: item.correctIndex,
    },
  }));

  return {
    sessionId: session.id,
    expiresAt: session.expiresAt.toISOString(),
    mode: session.mode,
    scope,
    scopeLabel: session.scopeLabel,
    items,
  };
}

export interface ReserveRealtimeSessionOutcome {
  created: boolean;
  response: GameCoreReserveRealtimeSessionResponse;
}

export interface ReserveRealtimeSessionDeps {
  userId: string;
  request: GameCoreReserveRealtimeSessionRequest;
  sessionRepo: ReserveSessionRepositoryPort;
  questionProvider: QuestionProvider;
  clock?: () => Date;
  requestId?: string;
}

/**
 * Executes `gameCore.reserveRealtimeSession` v1:
 *  1. Checks existing `(userId, reserveRequestId)` fast-path.
 *  2. Ensures enough questions in scope (`INSUFFICIENT_QUESTIONS` 400).
 *  3. Persists a new `authority = 'realtime'` session atomically on `(userId, reserveRequestId)`.
 *  4. Replays identical `(mode, scope)` with `created: false` (200) or rejects mismatch with `RESERVE_CONFLICT` (409).
 */
export async function reserveRealtimeSession(
  deps: ReserveRealtimeSessionDeps
): Promise<ReserveRealtimeSessionOutcome> {
  const { userId, request, sessionRepo, questionProvider, requestId } = deps;
  const clock = deps.clock ?? (() => new Date());

  if (!userId || typeof userId !== "string" || userId.trim().length === 0) {
    throw createForbiddenError("Authenticated user ID required", requestId);
  }

  if (typeof sessionRepo.reserveSession !== "function") {
    throw new Error("GameSessionRepository.reserveSession is required for realtime reservation.");
  }

  if (typeof sessionRepo.findByReserveRequestId === "function") {
    const existing = await sessionRepo.findByReserveRequestId(userId, request.reserveRequestId);
    if (existing) {
      if (!sameReserveParameters(existing, request)) {
        throw reserveConflict(
          "reserveRequestId was already used with a different mode or scope.",
          requestId
        );
      }
      return { created: false, response: toReserveProjection(existing) };
    }
  }

  const availableCount = await questionProvider.countAvailableQuestions(request.scope);
  if (availableCount < DEFAULT_RESERVE_ITEM_COUNT) {
    throw insufficientQuestions(
      `Insufficient questions in selected scope (${availableCount}/${DEFAULT_RESERVE_ITEM_COUNT})`,
      requestId
    );
  }

  const items = await questionProvider.getQuestionsForScope(request.scope, DEFAULT_RESERVE_ITEM_COUNT);
  if (items.length < DEFAULT_RESERVE_ITEM_COUNT) {
    throw insufficientQuestions(
      `Insufficient questions in selected scope (${items.length}/${DEFAULT_RESERVE_ITEM_COUNT})`,
      requestId
    );
  }

  const now = clock();
  const candidate: ReserveCapableSession = {
    id: randomUUID(),
    userId,
    mode: request.mode,
    scope: request.scope,
    scopeLabel: scopeLabelFor(request.scope),
    status: "active",
    items,
    answers: new Map(),
    createdAt: now,
    expiresAt: new Date(now.getTime() + DEFAULT_RESERVE_SESSION_DURATION_MS),
    idempotencyKeys: new Set(),
    authority: "realtime",
    reserveRequestId: request.reserveRequestId,
  };

  const persisted = await sessionRepo.reserveSession(candidate);
  if (persisted.kind === "existing") {
    if (!sameReserveParameters(persisted.session, request)) {
      throw reserveConflict(
        "reserveRequestId was already used with a different mode or scope.",
        requestId
      );
    }
    return { created: false, response: toReserveProjection(persisted.session) };
  }

  return { created: true, response: toReserveProjection(persisted.session) };
}
