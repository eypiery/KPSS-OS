/**
 * @fileoverview W11-G — `FinalizeGameSession` v1 semantics (D-W11-13): evidence digest, scoring and the decision table.
 *
 * Command `game-core.finalize-session` v1 (D-W11-12; schema owned by W11-C):
 *   request  `{ sessionId, finalizationVersion >= 1, source, evidence: { answers: [{ itemId, selectedIndex, elapsedMs }] },
 *              requestedAt }` — the answer array order IS the answer order (combo scoring depends on it);
 *   response `{ sessionId, finalizationVersion, status: COMMITTED | ALREADY_COMMITTED, evidenceDigest, result }`;
 *   errors   FINALIZATION_CONFLICT (+ storedVersion), SESSION_NOT_FOUND, SESSION_NOT_FINALIZABLE, EVIDENCE_INVALID.
 *
 * Client scores are never trusted:
 *   - user path (`source: "user-finish"`): the evidence is built from the STORED answers in repository order
 *     (`answered_at ASC, item_id ASC`) and the result is `summarizeSession` over the stored, server-computed
 *     `isCorrect` / `points` / `comboAfter` — exactly the pre-Wave-11 finish computation, so a user score never changes;
 *   - service path (`source: "realtime-game"`): the server recomputes `isCorrect` from the session's stored items and
 *     `comboAfter` / `points` in EVIDENCE order with `calculatePoints` / `summarizeSession`.
 *
 * Digest: sha256 hex over the canonical JSON of the evidence object — object keys sorted recursively, array order
 * preserved (the `canonicalJson` rule of `src/lib/account-lifecycle/registration-relay.ts`). The same answers in a
 * different order therefore have a different digest.
 */

import { createHash } from "node:crypto";
import {
  GAME_CORE_FINALIZE_SESSION_FAILURE_CODES,
  ServiceError,
  isGameCoreFinalizeEvidence,
  isGameCoreFinalizeSessionRequest,
  toGameCoreFinalizeScope,
  type ErrorCode,
  type GameCoreFinalizeSessionFailure,
  type GameCoreFinalizeSessionRequest,
  type GameCoreFinalizeSessionResponse,
} from "@kpss/contracts";
import { calculatePoints, summarizeSession } from "./scoring.js";
import type {
  FinalizationRecord,
  FinalizationSource,
  ServerGameAnswer,
  ServerGameResult,
  ServerGameSession,
} from "./types.js";

export const FINALIZE_SESSION_COMMAND = "game-core.finalize-session" as const;
export const FINALIZE_SESSION_COMMAND_VERSION = 1 as const;

/** The finalization version user `/finish` always commits (D-W11-13). */
export const USER_FINISH_FINALIZATION_VERSION = 1 as const;

/** v1 bounds (W11-C schema). */
export const FINALIZE_EVIDENCE_MAX_ANSWERS = 200 as const;
export const FINALIZE_ITEM_ID_MAX_LENGTH = 64 as const;

export const FINALIZATION_SOURCES = ["user-finish", "realtime-game"] as const satisfies readonly FinalizationSource[];

export const FINALIZE_ERROR_CODES = GAME_CORE_FINALIZE_SESSION_FAILURE_CODES;
export type FinalizeErrorCode = (typeof FINALIZE_ERROR_CODES)[number];

export interface FinalizeEvidenceAnswer {
  itemId: string;
  selectedIndex: number | null;
  elapsedMs: number;
}

export interface FinalizeEvidence {
  answers: FinalizeEvidenceAnswer[];
}

/** The W11-C command request / response (contract types). */
export type FinalizeGameSessionRequest = GameCoreFinalizeSessionRequest;
export type FinalizeGameSessionResponse = GameCoreFinalizeSessionResponse;
export type FinalizeGameSessionStatus = FinalizeGameSessionResponse["status"];

/** Session statuses that may be finalized (D-W11-13). `abandoned` / `expired` are refused. */
export const FINALIZABLE_STATUSES: ReadonlySet<string> = new Set(["active", "completed"]);

/**
 * A typed finalization failure. The HTTP body keeps the standard service-error envelope (`error.code` stays in the
 * generic `ErrorCode` vocabulary, so every existing consumer still types it) and carries the W11-C typed failure
 * detail as `error.failure` = `{ code, message, storedVersion? }` (`GameCoreFinalizeSessionFailure`; `storedVersion`
 * exactly for `FINALIZATION_CONFLICT`, `null` for a pre-0002 result row). The contract code is also
 * `error.details[0].code`.
 */
export class FinalizationError extends ServiceError {
  public readonly finalizeCode: FinalizeErrorCode;
  public readonly storedVersion?: number | null;

  constructor(options: {
    finalizeCode: FinalizeErrorCode;
    message: string;
    requestId?: string;
    storedVersion?: number | null;
  }) {
    const generic: Record<FinalizeErrorCode, { code: ErrorCode; statusCode: number }> = {
      FINALIZATION_CONFLICT: { code: "CONFLICT", statusCode: 409 },
      SESSION_NOT_FINALIZABLE: { code: "CONFLICT", statusCode: 409 },
      SESSION_NOT_FOUND: { code: "NOT_FOUND", statusCode: 404 },
      EVIDENCE_INVALID: { code: "BAD_REQUEST", statusCode: 400 },
    };
    super({
      ...generic[options.finalizeCode],
      message: options.message,
      details: [{ code: options.finalizeCode, message: options.message }],
      requestId: options.requestId,
    });
    // ServiceError's constructor pins its own prototype; restore ours so `failure()` / `toJSON()` apply.
    Object.setPrototypeOf(this, FinalizationError.prototype);
    this.finalizeCode = options.finalizeCode;
    if (options.finalizeCode === "FINALIZATION_CONFLICT") {
      this.storedVersion = options.storedVersion ?? null;
    }
  }

  /** The W11-C `GameCoreFinalizeSessionFailure` detail. */
  public failure(): GameCoreFinalizeSessionFailure {
    return this.finalizeCode === "FINALIZATION_CONFLICT"
      ? { code: this.finalizeCode, message: this.message, storedVersion: this.storedVersion ?? null }
      : { code: this.finalizeCode, message: this.message };
  }

  public override toJSON(): ReturnType<ServiceError["toJSON"]> {
    const base = super.toJSON();
    return { ...base, error: { ...base.error, failure: this.failure() } } as ReturnType<ServiceError["toJSON"]>;
  }
}

export function finalizationConflict(storedVersion: number | null, requestId?: string): FinalizationError {
  return new FinalizationError({
    finalizeCode: "FINALIZATION_CONFLICT",
    message:
      storedVersion === null
        ? "Session already has a result recorded before finalization versioning."
        : `Session is already finalized at version ${storedVersion}.`,
    storedVersion,
    requestId,
  });
}

export function sessionNotFinalizable(status: string, requestId?: string): FinalizationError {
  return new FinalizationError({
    finalizeCode: "SESSION_NOT_FINALIZABLE",
    message: `A session in status "${status}" cannot be finalized.`,
    requestId,
  });
}

export function evidenceInvalid(message: string, requestId?: string): FinalizationError {
  return new FinalizationError({ finalizeCode: "EVIDENCE_INVALID", message, requestId });
}

// --------------------------------------------------------------------------------------------------------------------
// Digest
// --------------------------------------------------------------------------------------------------------------------

/** Canonical JSON: object keys sorted recursively, array order PRESERVED, no whitespace, `undefined` dropped. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export function computeEvidenceDigest(evidence: FinalizeEvidence): string {
  return createHash("sha256").update(canonicalJson(evidence), "utf8").digest("hex");
}

// --------------------------------------------------------------------------------------------------------------------
// Evidence
// --------------------------------------------------------------------------------------------------------------------

/** Stored answers in repository order: `answered_at ASC, item_id ASC` (D-W11-13). */
export function orderStoredAnswers(session: ServerGameSession): ServerGameAnswer[] {
  return Array.from(session.answers.values()).sort((a, b) => {
    const t = a.answeredAt.getTime() - b.answeredAt.getTime();
    if (t !== 0) return t;
    return a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : 0;
  });
}

/** The user-path evidence: the stored answers, in repository order. */
export function evidenceFromStoredAnswers(session: ServerGameSession): FinalizeEvidence {
  return {
    answers: orderStoredAnswers(session).map((a) => ({
      itemId: a.itemId,
      selectedIndex: a.selectedIndex,
      elapsedMs: a.elapsedMs,
    })),
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function hasOnlyKeys(v: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(v).every((k) => allowed.includes(k));
}

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const ISO_DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function badRequest(message: string, requestId?: string): ServiceError {
  return new ServiceError({ code: "BAD_REQUEST", message, statusCode: 400, requestId });
}

/** Structural evidence check (shape, bounds, unique `itemId`). Session membership is checked by the scorer. */
export function parseEvidence(raw: unknown, requestId?: string): FinalizeEvidence {
  if (!isRecord(raw) || !hasOnlyKeys(raw, ["answers"]) || !Array.isArray(raw.answers)) {
    throw evidenceInvalid("evidence must be an object with an answers array.", requestId);
  }
  if (raw.answers.length > FINALIZE_EVIDENCE_MAX_ANSWERS) {
    throw evidenceInvalid(`evidence.answers allows at most ${FINALIZE_EVIDENCE_MAX_ANSWERS} entries.`, requestId);
  }
  const seen = new Set<string>();
  const answers: FinalizeEvidenceAnswer[] = raw.answers.map((a, index) => {
    if (!isRecord(a) || !hasOnlyKeys(a, ["itemId", "selectedIndex", "elapsedMs"])) {
      throw evidenceInvalid(`evidence.answers[${index}] has an invalid shape.`, requestId);
    }
    const { itemId, selectedIndex, elapsedMs } = a;
    if (typeof itemId !== "string" || itemId.length === 0 || itemId.length > FINALIZE_ITEM_ID_MAX_LENGTH) {
      throw evidenceInvalid(`evidence.answers[${index}].itemId is invalid.`, requestId);
    }
    if (selectedIndex !== null && !(typeof selectedIndex === "number" && Number.isInteger(selectedIndex))) {
      throw evidenceInvalid(`evidence.answers[${index}].selectedIndex must be an integer or null.`, requestId);
    }
    if (!(typeof elapsedMs === "number" && Number.isInteger(elapsedMs) && elapsedMs >= 0)) {
      throw evidenceInvalid(`evidence.answers[${index}].elapsedMs must be a non-negative integer.`, requestId);
    }
    if (seen.has(itemId)) {
      throw evidenceInvalid(`evidence.answers contains a duplicate itemId.`, requestId);
    }
    seen.add(itemId);
    return { itemId, selectedIndex: selectedIndex as number | null, elapsedMs };
  });
  // The W11-C predicate pins the exact schema bounds (smallint selectedIndex, int32 elapsedMs, code-point lengths).
  if (!isGameCoreFinalizeEvidence(raw)) {
    throw evidenceInvalid("evidence is outside the game-core.finalize-session v1 bounds.", requestId);
  }
  return { answers };
}

/**
 * Validates an internal-route command body (closed shape, W11-C `additionalProperties: false`). The internal route
 * accepts only `source: "realtime-game"`; user finishes go through the user route (D-W11-13 service path).
 */
export function parseFinalizeCommand(raw: unknown, pathSessionId: string, requestId?: string): FinalizeGameSessionRequest {
  const keys = ["sessionId", "finalizationVersion", "source", "evidence", "requestedAt"] as const;
  if (!isRecord(raw) || !hasOnlyKeys(raw, keys) || keys.some((k) => !(k in raw))) {
    throw badRequest("Finalize command body must contain exactly sessionId, finalizationVersion, source, evidence, requestedAt.", requestId);
  }
  if (typeof raw.sessionId !== "string" || !UUID_RE.test(raw.sessionId)) {
    throw badRequest("sessionId must be a UUID.", requestId);
  }
  if (raw.sessionId !== pathSessionId) {
    throw badRequest("sessionId in the body must equal the session id in the path.", requestId);
  }
  const version = raw.finalizationVersion;
  if (!(typeof version === "number" && Number.isInteger(version) && version >= 1)) {
    throw badRequest("finalizationVersion must be an integer >= 1.", requestId);
  }
  if (raw.source !== "realtime-game") {
    throw badRequest('The internal finalize command accepts only source "realtime-game".', requestId);
  }
  if (typeof raw.requestedAt !== "string" || !ISO_DATE_TIME_RE.test(raw.requestedAt) || Number.isNaN(Date.parse(raw.requestedAt))) {
    throw badRequest("requestedAt must be an ISO-8601 date-time.", requestId);
  }
  const evidence = parseEvidence(raw.evidence, requestId);
  if (!isGameCoreFinalizeSessionRequest(raw)) {
    throw badRequest("Finalize command body is outside the game-core.finalize-session v1 contract.", requestId);
  }
  return {
    sessionId: raw.sessionId,
    finalizationVersion: version,
    source: "realtime-game",
    evidence,
    requestedAt: raw.requestedAt,
  };
}

// --------------------------------------------------------------------------------------------------------------------
// Scoring
// --------------------------------------------------------------------------------------------------------------------

/** The scored answers the result is computed from. */
export interface ScoredEvidence {
  answers: ServerGameAnswer[];
}

/** User path: the stored, server-computed answers in repository order. Never re-scored. */
export function scoreStoredAnswers(session: ServerGameSession): ScoredEvidence {
  return { answers: orderStoredAnswers(session) };
}

/**
 * Service path: re-score the evidence against the session's stored items, in evidence order. An `itemId` not in the
 * session or a `selectedIndex` outside the item's options is `EVIDENCE_INVALID`.
 */
export function rescoreEvidence(
  session: ServerGameSession,
  evidence: FinalizeEvidence,
  answeredAt: Date,
  requestId?: string,
): ScoredEvidence {
  const items = new Map(session.items.map((item) => [item.id, item]));
  let previousCombo = 0;
  const answers = evidence.answers.map((a) => {
    const item = items.get(a.itemId);
    if (!item) throw evidenceInvalid(`Item '${a.itemId}' is not part of this session.`, requestId);
    if (a.selectedIndex !== null && (a.selectedIndex < 0 || a.selectedIndex >= item.options.length)) {
      throw evidenceInvalid(`selectedIndex for item '${a.itemId}' is outside its options.`, requestId);
    }
    const isCorrect = a.selectedIndex !== null && a.selectedIndex === item.correctIndex;
    const comboAfter = isCorrect ? previousCombo + 1 : 0;
    previousCombo = comboAfter;
    const answer: ServerGameAnswer = {
      itemId: a.itemId,
      selectedIndex: a.selectedIndex,
      isCorrect,
      points: calculatePoints(isCorrect, comboAfter),
      comboAfter,
      elapsedMs: a.elapsedMs,
      answeredAt,
    };
    return answer;
  });
  return { answers };
}

/** The authoritative result (same field order as the stored row, so a replay body is byte-identical). */
export function buildResult(session: ServerGameSession, scored: ScoredEvidence, completedAt: Date): ServerGameResult {
  // Fail closed: the result is returned on the W11-C internal route and copied into `game.session.completed`, so a stored
  // mode/scope the contract cannot represent must never be committed (W11-C review, lead fix).
  const scope = toGameCoreFinalizeScope(session.scope);
  if (session.mode !== "hizli-tur" || scope === null) {
    throw new FinalizationError({
      finalizeCode: "SESSION_NOT_FINALIZABLE",
      message: "The session's stored mode or scope cannot be represented in the finalize contract.",
    });
  }
  const summary = summarizeSession(scored.answers, session.items.length);
  const durationMs = scored.answers.reduce((sum, a) => sum + a.elapsedMs, 0);
  return {
    sessionId: session.id,
    userId: session.userId,
    mode: session.mode,
    scope,
    correctCount: summary.correctCount,
    wrongCount: summary.wrongCount,
    accuracy: summary.accuracy,
    bestCombo: summary.bestCombo,
    basePoints: summary.basePoints,
    comboPoints: summary.comboPoints,
    perfectBonus: summary.perfectBonus,
    totalScore: summary.totalScore,
    isPerfect: summary.isPerfect,
    durationMs,
    createdAt: completedAt.toISOString(),
  };
}

// --------------------------------------------------------------------------------------------------------------------
// Decision table
// --------------------------------------------------------------------------------------------------------------------

export type ExistingFinalizationDecision =
  | { kind: "replay" }
  | { kind: "conflict"; storedVersion: number };

/** A committed finalization exists: same `(version, digest)` → replay; anything else → conflict. */
export function decideAgainstExisting(
  existing: Pick<FinalizationRecord, "finalizationVersion" | "evidenceDigest">,
  finalizationVersion: number,
  evidenceDigest: string,
): ExistingFinalizationDecision {
  if (existing.finalizationVersion === finalizationVersion && existing.evidenceDigest === evidenceDigest) {
    return { kind: "replay" };
  }
  return { kind: "conflict", storedVersion: existing.finalizationVersion };
}
