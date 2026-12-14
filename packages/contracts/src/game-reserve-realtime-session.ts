/**
 * @fileoverview Canonical runtime surface of the W12-C `gameCore.reserveRealtimeSession` v1 command
 * (`contracts/schema/commands/game-core.reserve-realtime-session.v1.json`; WAVE12_EXECUTION_BRIEF §2 D-W12-5, §4 "W12-C").
 *
 * The neutral JSON Schema is the source of truth. The request is closed and never carries `userId` (Game Core derives
 * it from the verified Authorization Bearer token, §RT14). Answer keys in the response appear ONLY inside the
 * `x-visibility: server-only` `serverAnswerKey` field on `GameCoreReserveRealtimeSessionItem`.
 */

import type { GameMode, GameScope } from "./game.js";
import { isGameCoreFinalizeScope, isGameCoreIsoDateTime } from "./game-finalize-session.js";
import {
  REALTIME_GAME_ANSWER_SHAPES,
  REALTIME_GAME_CORRECT_INDEX_MAX,
  REALTIME_GAME_HREF_MAX_LENGTH,
  REALTIME_GAME_ITEM_ID_MAX_LENGTH,
  REALTIME_GAME_LABEL_MAX_LENGTH,
  REALTIME_GAME_MAX_ITEMS,
  REALTIME_GAME_MAX_OPTIONS,
  REALTIME_GAME_MIN_OPTIONS,
  REALTIME_GAME_OPTION_MAX_LENGTH,
  REALTIME_GAME_PROMPT_MAX_LENGTH,
  REALTIME_GAME_QUESTION_ID_MAX_LENGTH,
  REALTIME_GAME_SLUG_MAX_LENGTH,
  REALTIME_GAME_TIME_LIMIT_MAX_MS,
  REALTIME_GAME_TIME_LIMIT_MIN_MS,
  type RealtimeGameAnswerShape,
} from "./realtime-game-protocol.js";

export const GAME_CORE_RESERVE_REALTIME_SESSION_COMMAND = "gameCore.reserveRealtimeSession" as const;
export const GAME_CORE_RESERVE_REALTIME_SESSION_CONTRACT_ID = "game-core.reserve-realtime-session" as const;
export const GAME_CORE_RESERVE_REALTIME_SESSION_V1_CONTRACT_MAJOR = 1 as const;

export const GAME_CORE_RESERVE_FAILURE_MESSAGE_MAX_LENGTH = 512 as const;

export const GAME_CORE_RESERVE_REALTIME_SESSION_FAILURE_CODES = [
  "RESERVE_CONFLICT",
  "RESERVE_INVALID",
  "INSUFFICIENT_QUESTIONS",
] as const;
export type GameCoreReserveRealtimeSessionFailureCode =
  (typeof GAME_CORE_RESERVE_REALTIME_SESSION_FAILURE_CODES)[number];

/** Declared property keys of every closed object in `game-core.reserve-realtime-session.v1.json`, in schema order. */
export const GAME_CORE_RESERVE_REQUEST_FIELDS = ["reserveRequestId", "mode", "scope"] as const;
export const GAME_CORE_RESERVE_ANSWER_KEY_FIELDS = ["correctIndex"] as const;
export const GAME_CORE_RESERVE_ITEM_FIELDS = [
  "itemId",
  "questionId",
  "subjectSlug",
  "subjectLabel",
  "topicSlug",
  "topicTitle",
  "sectionTitle",
  "prompt",
  "options",
  "shape",
  "timeLimitMs",
  "href",
  "serverAnswerKey",
] as const;
export const GAME_CORE_RESERVE_RESPONSE_FIELDS = [
  "sessionId",
  "expiresAt",
  "mode",
  "scope",
  "scopeLabel",
  "items",
] as const;
export const GAME_CORE_RESERVE_FAILURE_FIELDS = ["code", "message"] as const;

export interface GameCoreReserveRealtimeSessionRequest {
  reserveRequestId: string;
  mode: GameMode;
  scope: GameScope;
}

/** SERVER-ONLY answer key carried inside `GameCoreReserveRealtimeSessionItem`. */
export interface GameCoreReserveRealtimeSessionAnswerKey {
  correctIndex: number;
}

/** SERVER-ONLY reserved session item returned to `realtime-game`. */
export interface GameCoreReserveRealtimeSessionItem {
  itemId: string;
  questionId?: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  options: string[];
  shape: RealtimeGameAnswerShape;
  timeLimitMs: number;
  href: string;
  serverAnswerKey: GameCoreReserveRealtimeSessionAnswerKey;
}

export interface GameCoreReserveRealtimeSessionResponse {
  sessionId: string;
  expiresAt: string;
  mode: GameMode;
  scope: GameScope;
  scopeLabel: string;
  items: GameCoreReserveRealtimeSessionItem[];
}

export interface GameCoreReserveRealtimeSessionFailure {
  code: GameCoreReserveRealtimeSessionFailureCode;
  message: string;
}

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const ANSWER_SHAPE_SET: ReadonlySet<string> = new Set(REALTIME_GAME_ANSWER_SHAPES);
const FAILURE_CODE_SET: ReadonlySet<string> = new Set(GAME_CORE_RESERVE_REALTIME_SESSION_FAILURE_CODES);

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

function isStringOfLength(v: unknown, min: number, max: number): v is string {
  if (typeof v !== "string") return false;
  const n = Array.from(v).length;
  return n >= min && n <= max;
}

function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

export function isGameCoreReserveRealtimeSessionRequest(v: unknown): v is GameCoreReserveRealtimeSessionRequest {
  if (!isRecord(v) || !hasKeys(v, GAME_CORE_RESERVE_REQUEST_FIELDS) || !hasOnlyKeys(v, GAME_CORE_RESERVE_REQUEST_FIELDS)) {
    return false;
  }
  if (!isUuid(v.reserveRequestId)) return false;
  if (v.mode !== "hizli-tur") return false;
  return isGameCoreFinalizeScope(v.scope);
}

export function isGameCoreReserveRealtimeSessionAnswerKey(v: unknown): v is GameCoreReserveRealtimeSessionAnswerKey {
  if (
    !isRecord(v) ||
    !hasKeys(v, GAME_CORE_RESERVE_ANSWER_KEY_FIELDS) ||
    !hasOnlyKeys(v, GAME_CORE_RESERVE_ANSWER_KEY_FIELDS)
  ) {
    return false;
  }
  return isIntInRange(v.correctIndex, 0, REALTIME_GAME_CORRECT_INDEX_MAX);
}

const RESERVE_ITEM_REQUIRED_FIELDS = GAME_CORE_RESERVE_ITEM_FIELDS.filter((f) => f !== "questionId");

export function isGameCoreReserveRealtimeSessionItem(v: unknown): v is GameCoreReserveRealtimeSessionItem {
  if (!isRecord(v) || !hasKeys(v, RESERVE_ITEM_REQUIRED_FIELDS) || !hasOnlyKeys(v, GAME_CORE_RESERVE_ITEM_FIELDS)) {
    return false;
  }
  if (!isStringOfLength(v.itemId, 1, REALTIME_GAME_ITEM_ID_MAX_LENGTH)) return false;
  if (Object.prototype.hasOwnProperty.call(v, "questionId") && !isStringOfLength(v.questionId, 1, REALTIME_GAME_QUESTION_ID_MAX_LENGTH)) {
    return false;
  }
  if (!isStringOfLength(v.subjectSlug, 1, REALTIME_GAME_SLUG_MAX_LENGTH)) return false;
  if (!isStringOfLength(v.subjectLabel, 1, REALTIME_GAME_LABEL_MAX_LENGTH)) return false;
  if (!isStringOfLength(v.topicSlug, 1, REALTIME_GAME_SLUG_MAX_LENGTH)) return false;
  if (!isStringOfLength(v.topicTitle, 1, REALTIME_GAME_LABEL_MAX_LENGTH)) return false;
  if (!isStringOfLength(v.sectionTitle, 0, REALTIME_GAME_LABEL_MAX_LENGTH)) return false;
  if (!isStringOfLength(v.prompt, 1, REALTIME_GAME_PROMPT_MAX_LENGTH)) return false;
  if (
    !Array.isArray(v.options) ||
    v.options.length < REALTIME_GAME_MIN_OPTIONS ||
    v.options.length > REALTIME_GAME_MAX_OPTIONS ||
    !v.options.every((opt) => isStringOfLength(opt, 1, REALTIME_GAME_OPTION_MAX_LENGTH))
  ) {
    return false;
  }
  if (typeof v.shape !== "string" || !ANSWER_SHAPE_SET.has(v.shape)) return false;
  if (!isIntInRange(v.timeLimitMs, REALTIME_GAME_TIME_LIMIT_MIN_MS, REALTIME_GAME_TIME_LIMIT_MAX_MS)) return false;
  if (!isStringOfLength(v.href, 1, REALTIME_GAME_HREF_MAX_LENGTH)) return false;
  return isGameCoreReserveRealtimeSessionAnswerKey(v.serverAnswerKey);
}

export function isGameCoreReserveRealtimeSessionResponse(v: unknown): v is GameCoreReserveRealtimeSessionResponse {
  if (!isRecord(v) || !hasKeys(v, GAME_CORE_RESERVE_RESPONSE_FIELDS) || !hasOnlyKeys(v, GAME_CORE_RESERVE_RESPONSE_FIELDS)) {
    return false;
  }
  if (!isUuid(v.sessionId)) return false;
  if (!isGameCoreIsoDateTime(v.expiresAt)) return false;
  if (v.mode !== "hizli-tur") return false;
  if (!isGameCoreFinalizeScope(v.scope)) return false;
  if (!isStringOfLength(v.scopeLabel, 1, REALTIME_GAME_LABEL_MAX_LENGTH)) return false;
  if (!Array.isArray(v.items) || v.items.length < 1 || v.items.length > REALTIME_GAME_MAX_ITEMS) return false;
  return v.items.every(isGameCoreReserveRealtimeSessionItem);
}

export function isGameCoreReserveRealtimeSessionFailure(v: unknown): v is GameCoreReserveRealtimeSessionFailure {
  if (!isRecord(v) || !hasKeys(v, GAME_CORE_RESERVE_FAILURE_FIELDS) || !hasOnlyKeys(v, GAME_CORE_RESERVE_FAILURE_FIELDS)) {
    return false;
  }
  if (typeof v.code !== "string" || !FAILURE_CODE_SET.has(v.code)) return false;
  return isStringOfLength(v.message, 1, GAME_CORE_RESERVE_FAILURE_MESSAGE_MAX_LENGTH);
}
