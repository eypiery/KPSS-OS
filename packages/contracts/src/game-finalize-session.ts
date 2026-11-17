/**
 * @fileoverview Canonical runtime surface of the W11-C `gameCore.finalizeSession` v1 command
 * (`contracts/schema/commands/game-core.finalize-session.v1.json`; WAVE11_EXECUTION_BRIEF §4 "W11-C",
 * D-W11-12, D-W11-13).
 *
 * The neutral JSON Schema is the source of truth. This hand-written surface is kept equivalent to the RESOLVED
 * schema and parity-locked in `src/__tests__/game-finalize-session-contract.test.ts` (Ajv vs predicate over the
 * golden vectors, plus field-set parity) and at compile time in `neutral-parity.ts`. The services have no `ajv`
 * dependency, so the predicates below are what a Node runtime uses.
 *
 * One deliberate difference from the schema (documented in the schema too): JSON Schema cannot express "every
 * `itemId` occurs at most once" across array items. {@link isGameCoreFinalizeEvidence} rejects any repeated
 * `itemId`; the schema's `uniqueItems` rejects only an exact duplicate answer. The predicate is therefore STRICTER
 * than the schema on exactly that rule and nowhere else.
 *
 * The result is field-for-field the hand-written {@link GameResultDto} (game.ts) at the TYPE level only. At runtime
 * game-api stores the client's session scope and game mode without checking them, so a stored result can fall outside
 * the closed `scope` / `mode` rules. The owner projects the stored scope with {@link toGameCoreFinalizeScope} and
 * fails closed on a `null` projection or a mode other than `hizli-tur`; it never returns the stored object unchecked.
 */

import type { GameResultDto, GameScope } from "./game.js";

/** The contract name (`x-contract.name`) and its golden prefix (D-W11-12). */
export const GAME_CORE_FINALIZE_SESSION_COMMAND = "gameCore.finalizeSession" as const;
export const GAME_CORE_FINALIZE_SESSION_CONTRACT_ID = "game-core.finalize-session" as const;
export const GAME_CORE_FINALIZE_SESSION_V1_CONTRACT_MAJOR = 1 as const;

/** Bounds of the command (schema-equal). */
export const GAME_CORE_FINALIZE_MAX_ANSWERS = 200 as const;
export const GAME_CORE_FINALIZE_ITEM_ID_MAX_LENGTH = 64 as const;
export const GAME_CORE_FINALIZE_VERSION_MIN = 1 as const;
export const GAME_CORE_FINALIZE_INT_MAX = 2147483647 as const;
export const GAME_CORE_FINALIZE_SELECTED_INDEX_MIN = -32768 as const;
export const GAME_CORE_FINALIZE_SELECTED_INDEX_MAX = 32767 as const;
export const GAME_CORE_FINALIZE_FAILURE_MESSAGE_MAX_LENGTH = 512 as const;
export const GAME_CORE_FINALIZE_SCOPE_SLUG_MAX_LENGTH = 128 as const;

/** The closed vocabularies, in schema order. */
export const GAME_CORE_FINALIZE_SESSION_SOURCES = ["user-finish", "realtime-game"] as const;
export type GameCoreFinalizeSessionSource = (typeof GAME_CORE_FINALIZE_SESSION_SOURCES)[number];

export const GAME_CORE_FINALIZE_SESSION_STATUSES = ["COMMITTED", "ALREADY_COMMITTED"] as const;
export type GameCoreFinalizeSessionStatus = (typeof GAME_CORE_FINALIZE_SESSION_STATUSES)[number];

export const GAME_CORE_FINALIZE_SESSION_FAILURE_CODES = [
  "FINALIZATION_CONFLICT",
  "SESSION_NOT_FOUND",
  "SESSION_NOT_FINALIZABLE",
  "EVIDENCE_INVALID",
] as const;
export type GameCoreFinalizeSessionFailureCode = (typeof GAME_CORE_FINALIZE_SESSION_FAILURE_CODES)[number];

/** The declared (and only permitted) keys of each closed object, in schema order. */
export const GAME_CORE_FINALIZE_REQUEST_FIELDS = ["sessionId", "finalizationVersion", "source", "evidence", "requestedAt"] as const;
export const GAME_CORE_FINALIZE_EVIDENCE_FIELDS = ["answers"] as const;
export const GAME_CORE_FINALIZE_ANSWER_FIELDS = ["itemId", "selectedIndex", "elapsedMs"] as const;
export const GAME_CORE_FINALIZE_RESPONSE_FIELDS = ["sessionId", "finalizationVersion", "status", "evidenceDigest", "result"] as const;
export const GAME_CORE_FINALIZE_RESULT_FIELDS = [
  "sessionId",
  "userId",
  "mode",
  "scope",
  "correctCount",
  "wrongCount",
  "accuracy",
  "bestCombo",
  "basePoints",
  "comboPoints",
  "perfectBonus",
  "totalScore",
  "isPerfect",
  "durationMs",
  "createdAt",
] as const;
export const GAME_CORE_FINALIZE_SCOPE_FIELDS = ["mode", "subjectSlug", "topicSlug"] as const;
export const GAME_CORE_FINALIZE_FAILURE_FIELDS = ["code", "message", "storedVersion"] as const;

/** One answer of the evidence: the choice only, never a correctness flag or score. */
export interface GameCoreFinalizeEvidenceAnswer {
  itemId: string;
  selectedIndex: number | null;
  elapsedMs: number;
}

/** The ordered evidence (array order = answer order, significant). */
export interface GameCoreFinalizeEvidence {
  answers: GameCoreFinalizeEvidenceAnswer[];
}

/** `gameCore.finalizeSession` v1 request. */
export interface GameCoreFinalizeSessionRequest {
  sessionId: string;
  finalizationVersion: number;
  source: GameCoreFinalizeSessionSource;
  evidence: GameCoreFinalizeEvidence;
  requestedAt: string;
}

/** The server-computed result (= the hand-written `GameResultDto`). */
export type GameCoreFinalizeResult = GameResultDto;

/** `gameCore.finalizeSession` v1 response. */
export interface GameCoreFinalizeSessionResponse {
  sessionId: string;
  finalizationVersion: number;
  status: GameCoreFinalizeSessionStatus;
  /** Lower-case hex sha256 of the canonical JSON of the evidence (keys sorted, array order preserved). */
  evidenceDigest: string;
  result: GameCoreFinalizeResult;
}

/** The typed failure detail; `storedVersion` is present exactly for `FINALIZATION_CONFLICT`. */
export interface GameCoreFinalizeSessionFailure {
  code: GameCoreFinalizeSessionFailureCode;
  message: string;
  storedVersion?: number | null;
}

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
// RFC 3339 date-time (the Ajv `date-time` format): a calendar date, a time and a mandatory offset.
const ISO_DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$/;

const SOURCE_SET: ReadonlySet<string> = new Set(GAME_CORE_FINALIZE_SESSION_SOURCES);
const STATUS_SET: ReadonlySet<string> = new Set(GAME_CORE_FINALIZE_SESSION_STATUSES);
const FAILURE_CODE_SET: ReadonlySet<string> = new Set(GAME_CORE_FINALIZE_SESSION_FAILURE_CODES);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function hasOnlyKeys(o: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(o).every((k) => allowed.includes(k));
}

function hasKeys(o: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.every((k) => Object.prototype.hasOwnProperty.call(o, k));
}

function isIntInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}

/** Length in Unicode code points (the JSON Schema `maxLength` measure). */
function isStringOfLength(v: unknown, min: number, max: number): v is string {
  if (typeof v !== "string") return false;
  const n = Array.from(v).length;
  return n >= min && n <= max;
}

function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

/** True iff `v` is an RFC 3339 date-time with a real calendar date and a valid clock time. */
export function isGameCoreIsoDateTime(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = ISO_DATE_TIME_RE.exec(v);
  if (!m) return false;
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number) as [number, number, number, number, number, number];
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
  return day <= dim && hour <= 23 && minute <= 59 && second <= 60;
}

/** True iff `v` is a valid closed evidence answer. */
export function isGameCoreFinalizeEvidenceAnswer(v: unknown): v is GameCoreFinalizeEvidenceAnswer {
  if (!isRecord(v) || !hasKeys(v, GAME_CORE_FINALIZE_ANSWER_FIELDS) || !hasOnlyKeys(v, GAME_CORE_FINALIZE_ANSWER_FIELDS)) return false;
  if (!isStringOfLength(v.itemId, 1, GAME_CORE_FINALIZE_ITEM_ID_MAX_LENGTH)) return false;
  if (v.selectedIndex !== null && !isIntInRange(v.selectedIndex, GAME_CORE_FINALIZE_SELECTED_INDEX_MIN, GAME_CORE_FINALIZE_SELECTED_INDEX_MAX)) return false;
  return isIntInRange(v.elapsedMs, 0, GAME_CORE_FINALIZE_INT_MAX);
}

/**
 * True iff `v` is a valid closed evidence: at most {@link GAME_CORE_FINALIZE_MAX_ANSWERS} valid answers and NO
 * repeated `itemId` (stricter than the schema's `uniqueItems`, see the file header).
 */
export function isGameCoreFinalizeEvidence(v: unknown): v is GameCoreFinalizeEvidence {
  if (!isRecord(v) || !hasKeys(v, GAME_CORE_FINALIZE_EVIDENCE_FIELDS) || !hasOnlyKeys(v, GAME_CORE_FINALIZE_EVIDENCE_FIELDS)) return false;
  if (!Array.isArray(v.answers) || v.answers.length > GAME_CORE_FINALIZE_MAX_ANSWERS) return false;
  if (!v.answers.every(isGameCoreFinalizeEvidenceAnswer)) return false;
  const ids = (v.answers as GameCoreFinalizeEvidenceAnswer[]).map((a) => a.itemId);
  return new Set(ids).size === ids.length;
}

/** True iff `v` is a valid closed `gameCore.finalizeSession` v1 request. */
export function isGameCoreFinalizeSessionRequest(v: unknown): v is GameCoreFinalizeSessionRequest {
  if (!isRecord(v) || !hasKeys(v, GAME_CORE_FINALIZE_REQUEST_FIELDS) || !hasOnlyKeys(v, GAME_CORE_FINALIZE_REQUEST_FIELDS)) return false;
  if (!isUuid(v.sessionId)) return false;
  if (!isIntInRange(v.finalizationVersion, GAME_CORE_FINALIZE_VERSION_MIN, GAME_CORE_FINALIZE_INT_MAX)) return false;
  if (typeof v.source !== "string" || !SOURCE_SET.has(v.source)) return false;
  if (!isGameCoreFinalizeEvidence(v.evidence)) return false;
  return isGameCoreIsoDateTime(v.requestedAt);
}

/** True iff `v` is a valid closed session scope (the `GameScope` union, schema-equal). */
export function isGameCoreFinalizeScope(v: unknown): v is GameScope {
  if (!isRecord(v) || !hasKeys(v, ["mode"]) || !hasOnlyKeys(v, GAME_CORE_FINALIZE_SCOPE_FIELDS)) return false;
  const slug = (s: unknown) => isStringOfLength(s, 1, GAME_CORE_FINALIZE_SCOPE_SLUG_MAX_LENGTH);
  const has = (k: string) => Object.prototype.hasOwnProperty.call(v, k);
  if (has("subjectSlug") && !slug(v.subjectSlug)) return false;
  if (has("topicSlug") && !slug(v.topicSlug)) return false;
  switch (v.mode) {
    case "karisik":
      return !has("subjectSlug") && !has("topicSlug");
    case "ders":
      return has("subjectSlug") && !has("topicSlug");
    case "konu":
      return has("subjectSlug") && has("topicSlug");
    default:
      return false;
  }
}

/**
 * Projects a STORED session scope (`game_sessions.scope`, free JSONB) onto the closed contract scope, or returns
 * `null` when it cannot.
 *
 * game-api stores the client's `StartGameSessionRequest.scope` as sent (`request.scope ?? { mode: "karisik" }`), so
 * a stored scope can carry keys its mode never used, e.g. `{ mode: "karisik", subjectSlug }` or
 * `{ mode: "ders", subjectSlug, topicSlug }`. Such a scope fails {@link isGameCoreFinalizeScope}. The projection
 * keeps exactly the keys the mode uses: `karisik` keeps none, `ders` keeps `subjectSlug`, `konu` keeps
 * `subjectSlug` and `topicSlug`. This is the scope content-api's internal question route builds from the same input
 * (`services/content-api/src/routes/internal-game.ts`), and the mock provider filters by the same keys only, so the
 * projection is the scope the session was actually played with. Nothing is added or guessed.
 *
 * It returns `null` (the owner must fail closed, never default) when the stored value is not an object, its mode is
 * not one of the three, or a slug the mode needs is missing or outside the contract bounds.
 */
export function toGameCoreFinalizeScope(stored: unknown): GameScope | null {
  if (!isRecord(stored)) return null;
  const slug = (s: unknown): s is string => isStringOfLength(s, 1, GAME_CORE_FINALIZE_SCOPE_SLUG_MAX_LENGTH);
  switch (stored.mode) {
    case "karisik":
      return { mode: "karisik" };
    case "ders":
      return slug(stored.subjectSlug) ? { mode: "ders", subjectSlug: stored.subjectSlug } : null;
    case "konu":
      return slug(stored.subjectSlug) && slug(stored.topicSlug)
        ? { mode: "konu", subjectSlug: stored.subjectSlug, topicSlug: stored.topicSlug }
        : null;
    default:
      return null;
  }
}

/** True iff `v` is a valid closed server-computed result. */
export function isGameCoreFinalizeResult(v: unknown): v is GameCoreFinalizeResult {
  if (!isRecord(v) || !hasKeys(v, GAME_CORE_FINALIZE_RESULT_FIELDS) || !hasOnlyKeys(v, GAME_CORE_FINALIZE_RESULT_FIELDS)) return false;
  if (!isUuid(v.sessionId) || !isUuid(v.userId)) return false;
  if (v.mode !== "hizli-tur") return false;
  if (!isGameCoreFinalizeScope(v.scope)) return false;
  for (const k of ["correctCount", "wrongCount", "bestCombo"] as const) if (!isIntInRange(v[k], 0, 32767)) return false;
  if (!isIntInRange(v.accuracy, 0, 100)) return false;
  for (const k of ["basePoints", "comboPoints", "perfectBonus", "totalScore", "durationMs"] as const) {
    if (!isIntInRange(v[k], 0, GAME_CORE_FINALIZE_INT_MAX)) return false;
  }
  if (typeof v.isPerfect !== "boolean") return false;
  return isGameCoreIsoDateTime(v.createdAt);
}

/** True iff `v` is a valid closed `gameCore.finalizeSession` v1 response. */
export function isGameCoreFinalizeSessionResponse(v: unknown): v is GameCoreFinalizeSessionResponse {
  if (!isRecord(v) || !hasKeys(v, GAME_CORE_FINALIZE_RESPONSE_FIELDS) || !hasOnlyKeys(v, GAME_CORE_FINALIZE_RESPONSE_FIELDS)) return false;
  if (!isUuid(v.sessionId)) return false;
  if (!isIntInRange(v.finalizationVersion, GAME_CORE_FINALIZE_VERSION_MIN, GAME_CORE_FINALIZE_INT_MAX)) return false;
  if (typeof v.status !== "string" || !STATUS_SET.has(v.status)) return false;
  if (typeof v.evidenceDigest !== "string" || !SHA256_HEX_RE.test(v.evidenceDigest)) return false;
  return isGameCoreFinalizeResult(v.result);
}

/** True iff `v` is a valid closed failure detail (`storedVersion` present exactly for `FINALIZATION_CONFLICT`). */
export function isGameCoreFinalizeSessionFailure(v: unknown): v is GameCoreFinalizeSessionFailure {
  if (!isRecord(v) || !hasKeys(v, ["code", "message"]) || !hasOnlyKeys(v, GAME_CORE_FINALIZE_FAILURE_FIELDS)) return false;
  if (typeof v.code !== "string" || !FAILURE_CODE_SET.has(v.code)) return false;
  if (!isStringOfLength(v.message, 1, GAME_CORE_FINALIZE_FAILURE_MESSAGE_MAX_LENGTH)) return false;
  const hasStored = Object.prototype.hasOwnProperty.call(v, "storedVersion");
  if (v.code !== "FINALIZATION_CONFLICT") return !hasStored;
  return hasStored && (v.storedVersion === null || isIntInRange(v.storedVersion, GAME_CORE_FINALIZE_VERSION_MIN, GAME_CORE_FINALIZE_INT_MAX));
}
