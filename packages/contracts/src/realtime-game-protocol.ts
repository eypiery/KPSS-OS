/**
 * @fileoverview Canonical runtime surface of the W12-C `realtimeGame.protocol` v1 shared protocol
 * (`contracts/schema/shared/realtime-game-protocol.v1.json`; WAVE12_EXECUTION_BRIEF §2 D-W12-7, §4 "W12-C").
 *
 * The neutral JSON Schema is the source of truth. Every protocol message has its own closed `$defs` entry with
 * `type` as a `const` (no union anywhere in the schema). Every client-visible message obeys the learner answer-key ban
 * (`QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY`); `RealtimeGameCheckpoint` and `RealtimeGameServerItem` are
 * `x-visibility: server-only`.
 */

import type { GameMode, GameScope } from "./game.js";
import {
  isGameCoreFinalizeEvidence,
  isGameCoreFinalizeScope,
  isGameCoreIsoDateTime,
  type GameCoreFinalizeEvidence,
} from "./game-finalize-session.js";

export const REALTIME_GAME_PROTOCOL_NAME = "realtimeGame.protocol" as const;
export const REALTIME_GAME_PROTOCOL_CONTRACT_ID = "realtime-game.protocol" as const;
export const REALTIME_GAME_PROTOCOL_V1_CONTRACT_MAJOR = 1 as const;

/** Wire message size ceiling in UTF-8 bytes (recorded from `realtime-game.protocol.v1.max-size.golden.json`). */
export const REALTIME_GAME_MAX_MESSAGE_BYTES = 32768 as const;

/** Schema bounds. */
export const REALTIME_GAME_TOKEN_MAX_LENGTH = 8192 as const;
export const REALTIME_GAME_RESUME_TOKEN_MIN_LENGTH = 16 as const;
export const REALTIME_GAME_RESUME_TOKEN_MAX_LENGTH = 512 as const;
export const REALTIME_GAME_ITEM_ID_MAX_LENGTH = 64 as const;
export const REALTIME_GAME_QUESTION_ID_MAX_LENGTH = 128 as const;
export const REALTIME_GAME_SLUG_MAX_LENGTH = 128 as const;
export const REALTIME_GAME_LABEL_MAX_LENGTH = 256 as const;
export const REALTIME_GAME_PROMPT_MAX_LENGTH = 4000 as const;
export const REALTIME_GAME_OPTION_MAX_LENGTH = 1000 as const;
export const REALTIME_GAME_HREF_MAX_LENGTH = 512 as const;
export const REALTIME_GAME_ERROR_CODE_MAX_LENGTH = 64 as const;
export const REALTIME_GAME_ERROR_MESSAGE_MAX_LENGTH = 512 as const;
export const REALTIME_GAME_MIN_OPTIONS = 2 as const;
export const REALTIME_GAME_MAX_OPTIONS = 11 as const;
export const REALTIME_GAME_TIME_LIMIT_MIN_MS = 1000 as const;
export const REALTIME_GAME_TIME_LIMIT_MAX_MS = 600000 as const;
export const REALTIME_GAME_MAX_ITEMS = 200 as const;
export const REALTIME_GAME_INT_MAX = 2147483647 as const;
export const REALTIME_GAME_SMALLINT_MIN = -32768 as const;
export const REALTIME_GAME_SMALLINT_MAX = 32767 as const;
export const REALTIME_GAME_CORRECT_INDEX_MAX = 10 as const;

/** Closed vocabularies, in schema order. */
export const REALTIME_GAME_ANSWER_SHAPES = ["yil", "tarih", "sayi", "metin"] as const;
export type RealtimeGameAnswerShape = (typeof REALTIME_GAME_ANSWER_SHAPES)[number];

export const REALTIME_GAME_ANSWER_VERDICTS = ["right", "wrong", "timeout"] as const;
export type RealtimeGameAnswerVerdict = (typeof REALTIME_GAME_ANSWER_VERDICTS)[number];

export const REALTIME_GAME_FINALIZE_STATES = ["pending_confirmation", "confirmed", "rejected"] as const;
export type RealtimeGameFinalizeState = (typeof REALTIME_GAME_FINALIZE_STATES)[number];

export const REALTIME_GAME_TERMINATION_OUTCOMES = [
  "finished",
  "expired",
  "safe-terminated",
  "identity-mismatch",
  "start-rejected",
  "overloaded",
  "draining",
  "protocol-error",
] as const;
export type RealtimeGameTerminationOutcome = (typeof REALTIME_GAME_TERMINATION_OUTCOMES)[number];

export const REALTIME_GAME_CHECKPOINT_STATUSES = [
  "active",
  "finalizing",
  "safe-terminated",
  "finished",
  "expired",
] as const;
export type RealtimeGameCheckpointStatus = (typeof REALTIME_GAME_CHECKPOINT_STATUSES)[number];

export const REALTIME_GAME_CLIENT_MESSAGE_TYPES = ["hello", "resume", "answer", "leave", "ping"] as const;
export type RealtimeGameClientMessageType = (typeof REALTIME_GAME_CLIENT_MESSAGE_TYPES)[number];

export const REALTIME_GAME_SERVER_MESSAGE_TYPES = [
  "welcome",
  "question",
  "answer-result",
  "finalize-status",
  "terminated",
  "error",
  "pong",
] as const;
export type RealtimeGameServerMessageType = (typeof REALTIME_GAME_SERVER_MESSAGE_TYPES)[number];

/** Declared property keys of every closed object in `realtime-game-protocol.v1.json`, in schema order. */
export const REALTIME_GAME_HELLO_START_FIELDS = ["mode", "scope"] as const;
export const REALTIME_GAME_HELLO_MESSAGE_FIELDS = ["type", "token", "start"] as const;
export const REALTIME_GAME_RESUME_MESSAGE_FIELDS = ["type", "token", "sessionId", "resumeToken"] as const;
export const REALTIME_GAME_ANSWER_MESSAGE_FIELDS = ["type", "itemId", "choiceIndex", "clientSeq"] as const;
export const REALTIME_GAME_LEAVE_MESSAGE_FIELDS = ["type"] as const;
export const REALTIME_GAME_PING_MESSAGE_FIELDS = ["type"] as const;
export const REALTIME_GAME_WELCOME_MESSAGE_FIELDS = ["type", "sessionId", "resumeToken", "expiresAt", "itemCount"] as const;
export const REALTIME_GAME_QUESTION_ITEM_FIELDS = [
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
] as const;
export const REALTIME_GAME_QUESTION_MESSAGE_FIELDS = ["type", "index", "item"] as const;
export const REALTIME_GAME_ANSWER_RESULT_MESSAGE_FIELDS = [
  "type",
  "itemId",
  "verdict",
  "points",
  "comboAfter",
  "advisory",
] as const;
export const REALTIME_GAME_FINALIZE_STATUS_MESSAGE_FIELDS = ["type", "state"] as const;
export const REALTIME_GAME_TERMINATED_MESSAGE_FIELDS = ["type", "outcome"] as const;
export const REALTIME_GAME_ERROR_MESSAGE_FIELDS = ["type", "code", "message"] as const;
export const REALTIME_GAME_PONG_MESSAGE_FIELDS = ["type"] as const;
export const REALTIME_GAME_SERVER_ITEM_FIELDS = [
  "itemId",
  "questionId",
  "subjectSlug",
  "subjectLabel",
  "topicSlug",
  "topicTitle",
  "sectionTitle",
  "prompt",
  "options",
  "correctIndex",
  "shape",
  "timeLimitMs",
  "href",
] as const;
export const REALTIME_GAME_CHECKPOINT_FIELDS = [
  "sessionId",
  "userId",
  "mode",
  "scope",
  "scopeLabel",
  "resumeTokenHash",
  "expiresAt",
  "checkpointedAt",
  "currentIndex",
  "combo",
  "score",
  "items",
  "evidence",
  "status",
] as const;

/** Client -> server start payload inside `hello`. */
export interface RealtimeGameHelloStart {
  mode: GameMode;
  scope: GameScope;
}

export interface RealtimeGameHelloMessage {
  type: "hello";
  token: string;
  start: RealtimeGameHelloStart;
}

export interface RealtimeGameResumeMessage {
  type: "resume";
  token: string;
  sessionId: string;
  resumeToken: string;
}

export interface RealtimeGameAnswerMessage {
  type: "answer";
  itemId: string;
  choiceIndex: number | null;
  clientSeq: number;
}

export interface RealtimeGameLeaveMessage {
  type: "leave";
}

export interface RealtimeGamePingMessage {
  type: "ping";
}

export type RealtimeGameClientMessage =
  | RealtimeGameHelloMessage
  | RealtimeGameResumeMessage
  | RealtimeGameAnswerMessage
  | RealtimeGameLeaveMessage
  | RealtimeGamePingMessage;

export interface RealtimeGameWelcomeMessage {
  type: "welcome";
  sessionId: string;
  resumeToken: string;
  expiresAt: string;
  itemCount: number;
}

export interface RealtimeGameQuestionItem {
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
}

export interface RealtimeGameQuestionMessage {
  type: "question";
  index: number;
  item: RealtimeGameQuestionItem;
}

export interface RealtimeGameAnswerResultMessage {
  type: "answer-result";
  itemId: string;
  verdict: RealtimeGameAnswerVerdict;
  points: number;
  comboAfter: number;
  advisory: true;
}

export interface RealtimeGameFinalizeStatusMessage {
  type: "finalize-status";
  state: RealtimeGameFinalizeState;
}

export interface RealtimeGameTerminatedMessage {
  type: "terminated";
  outcome: RealtimeGameTerminationOutcome;
}

export interface RealtimeGameErrorMessage {
  type: "error";
  code: string;
  message: string;
}

export interface RealtimeGamePongMessage {
  type: "pong";
}

export type RealtimeGameServerMessage =
  | RealtimeGameWelcomeMessage
  | RealtimeGameQuestionMessage
  | RealtimeGameAnswerResultMessage
  | RealtimeGameFinalizeStatusMessage
  | RealtimeGameTerminatedMessage
  | RealtimeGameErrorMessage
  | RealtimeGamePongMessage;

/** SERVER-ONLY item stored inside `RealtimeGameCheckpoint`. */
export interface RealtimeGameServerItem {
  itemId: string;
  questionId?: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  shape: RealtimeGameAnswerShape;
  timeLimitMs: number;
  href: string;
}

/** SERVER-ONLY Class-C recovery checkpoint (§RT22). */
export interface RealtimeGameCheckpoint {
  sessionId: string;
  userId: string;
  mode: GameMode;
  scope: GameScope;
  scopeLabel: string;
  resumeTokenHash: string;
  expiresAt: string;
  checkpointedAt: string;
  currentIndex: number;
  combo: number;
  score: number;
  items: RealtimeGameServerItem[];
  evidence: GameCoreFinalizeEvidence;
  status: RealtimeGameCheckpointStatus;
}

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const ERROR_CODE_RE = /^[A-Z][A-Z0-9_]*$/;

const ANSWER_SHAPE_SET: ReadonlySet<string> = new Set(REALTIME_GAME_ANSWER_SHAPES);
const VERDICT_SET: ReadonlySet<string> = new Set(REALTIME_GAME_ANSWER_VERDICTS);
const FINALIZE_STATE_SET: ReadonlySet<string> = new Set(REALTIME_GAME_FINALIZE_STATES);
const TERMINATION_OUTCOME_SET: ReadonlySet<string> = new Set(REALTIME_GAME_TERMINATION_OUTCOMES);
const CHECKPOINT_STATUS_SET: ReadonlySet<string> = new Set(REALTIME_GAME_CHECKPOINT_STATUSES);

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

/** Length in Unicode code points (matches JSON Schema `minLength`/`maxLength`). */
function isStringOfLength(v: unknown, min: number, max: number): v is string {
  if (typeof v !== "string") return false;
  const n = Array.from(v).length;
  return n >= min && n <= max;
}

function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function isItemBase(v: Record<string, unknown>): boolean {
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
  return isStringOfLength(v.href, 1, REALTIME_GAME_HREF_MAX_LENGTH);
}

export function isRealtimeGameHelloStart(v: unknown): v is RealtimeGameHelloStart {
  if (!isRecord(v) || !hasKeys(v, REALTIME_GAME_HELLO_START_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_HELLO_START_FIELDS)) {
    return false;
  }
  return v.mode === "hizli-tur" && isGameCoreFinalizeScope(v.scope);
}

export function isRealtimeGameHelloMessage(v: unknown): v is RealtimeGameHelloMessage {
  if (!isRecord(v) || !hasKeys(v, REALTIME_GAME_HELLO_MESSAGE_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_HELLO_MESSAGE_FIELDS)) {
    return false;
  }
  if (v.type !== "hello") return false;
  if (!isStringOfLength(v.token, 1, REALTIME_GAME_TOKEN_MAX_LENGTH)) return false;
  return isRealtimeGameHelloStart(v.start);
}

export function isRealtimeGameResumeMessage(v: unknown): v is RealtimeGameResumeMessage {
  if (!isRecord(v) || !hasKeys(v, REALTIME_GAME_RESUME_MESSAGE_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_RESUME_MESSAGE_FIELDS)) {
    return false;
  }
  if (v.type !== "resume") return false;
  if (!isStringOfLength(v.token, 1, REALTIME_GAME_TOKEN_MAX_LENGTH)) return false;
  if (!isUuid(v.sessionId)) return false;
  return isStringOfLength(v.resumeToken, REALTIME_GAME_RESUME_TOKEN_MIN_LENGTH, REALTIME_GAME_RESUME_TOKEN_MAX_LENGTH);
}

export function isRealtimeGameAnswerMessage(v: unknown): v is RealtimeGameAnswerMessage {
  if (!isRecord(v) || !hasKeys(v, REALTIME_GAME_ANSWER_MESSAGE_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_ANSWER_MESSAGE_FIELDS)) {
    return false;
  }
  if (v.type !== "answer") return false;
  if (!isStringOfLength(v.itemId, 1, REALTIME_GAME_ITEM_ID_MAX_LENGTH)) return false;
  if (v.choiceIndex !== null && !isIntInRange(v.choiceIndex, REALTIME_GAME_SMALLINT_MIN, REALTIME_GAME_SMALLINT_MAX)) {
    return false;
  }
  return isIntInRange(v.clientSeq, 0, REALTIME_GAME_INT_MAX);
}

export function isRealtimeGameLeaveMessage(v: unknown): v is RealtimeGameLeaveMessage {
  if (!isRecord(v) || !hasKeys(v, REALTIME_GAME_LEAVE_MESSAGE_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_LEAVE_MESSAGE_FIELDS)) {
    return false;
  }
  return v.type === "leave";
}

export function isRealtimeGamePingMessage(v: unknown): v is RealtimeGamePingMessage {
  if (!isRecord(v) || !hasKeys(v, REALTIME_GAME_PING_MESSAGE_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_PING_MESSAGE_FIELDS)) {
    return false;
  }
  return v.type === "ping";
}

export function isRealtimeGameClientMessage(v: unknown): v is RealtimeGameClientMessage {
  return (
    isRealtimeGameHelloMessage(v) ||
    isRealtimeGameResumeMessage(v) ||
    isRealtimeGameAnswerMessage(v) ||
    isRealtimeGameLeaveMessage(v) ||
    isRealtimeGamePingMessage(v)
  );
}

export function isRealtimeGameWelcomeMessage(v: unknown): v is RealtimeGameWelcomeMessage {
  if (!isRecord(v) || !hasKeys(v, REALTIME_GAME_WELCOME_MESSAGE_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_WELCOME_MESSAGE_FIELDS)) {
    return false;
  }
  if (v.type !== "welcome") return false;
  if (!isUuid(v.sessionId)) return false;
  if (!isStringOfLength(v.resumeToken, REALTIME_GAME_RESUME_TOKEN_MIN_LENGTH, REALTIME_GAME_RESUME_TOKEN_MAX_LENGTH)) return false;
  if (!isGameCoreIsoDateTime(v.expiresAt)) return false;
  return isIntInRange(v.itemCount, 1, REALTIME_GAME_MAX_ITEMS);
}

const QUESTION_ITEM_REQUIRED_FIELDS = REALTIME_GAME_QUESTION_ITEM_FIELDS.filter((f) => f !== "questionId");

export function isRealtimeGameQuestionItem(v: unknown): v is RealtimeGameQuestionItem {
  if (!isRecord(v) || !hasKeys(v, QUESTION_ITEM_REQUIRED_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_QUESTION_ITEM_FIELDS)) {
    return false;
  }
  return isItemBase(v);
}

export function isRealtimeGameQuestionMessage(v: unknown): v is RealtimeGameQuestionMessage {
  if (!isRecord(v) || !hasKeys(v, REALTIME_GAME_QUESTION_MESSAGE_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_QUESTION_MESSAGE_FIELDS)) {
    return false;
  }
  if (v.type !== "question") return false;
  if (!isIntInRange(v.index, 0, REALTIME_GAME_MAX_ITEMS - 1)) return false;
  return isRealtimeGameQuestionItem(v.item);
}

export function isRealtimeGameAnswerResultMessage(v: unknown): v is RealtimeGameAnswerResultMessage {
  if (
    !isRecord(v) ||
    !hasKeys(v, REALTIME_GAME_ANSWER_RESULT_MESSAGE_FIELDS) ||
    !hasOnlyKeys(v, REALTIME_GAME_ANSWER_RESULT_MESSAGE_FIELDS)
  ) {
    return false;
  }
  if (v.type !== "answer-result") return false;
  if (!isStringOfLength(v.itemId, 1, REALTIME_GAME_ITEM_ID_MAX_LENGTH)) return false;
  if (typeof v.verdict !== "string" || !VERDICT_SET.has(v.verdict)) return false;
  if (!isIntInRange(v.points, 0, REALTIME_GAME_INT_MAX)) return false;
  if (!isIntInRange(v.comboAfter, 0, REALTIME_GAME_SMALLINT_MAX)) return false;
  return v.advisory === true;
}

export function isRealtimeGameFinalizeStatusMessage(v: unknown): v is RealtimeGameFinalizeStatusMessage {
  if (
    !isRecord(v) ||
    !hasKeys(v, REALTIME_GAME_FINALIZE_STATUS_MESSAGE_FIELDS) ||
    !hasOnlyKeys(v, REALTIME_GAME_FINALIZE_STATUS_MESSAGE_FIELDS)
  ) {
    return false;
  }
  return v.type === "finalize-status" && typeof v.state === "string" && FINALIZE_STATE_SET.has(v.state);
}

export function isRealtimeGameTerminatedMessage(v: unknown): v is RealtimeGameTerminatedMessage {
  if (!isRecord(v) || !hasKeys(v, REALTIME_GAME_TERMINATED_MESSAGE_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_TERMINATED_MESSAGE_FIELDS)) {
    return false;
  }
  return v.type === "terminated" && typeof v.outcome === "string" && TERMINATION_OUTCOME_SET.has(v.outcome);
}

export function isRealtimeGameErrorMessage(v: unknown): v is RealtimeGameErrorMessage {
  if (!isRecord(v) || !hasKeys(v, REALTIME_GAME_ERROR_MESSAGE_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_ERROR_MESSAGE_FIELDS)) {
    return false;
  }
  if (v.type !== "error") return false;
  if (!isStringOfLength(v.code, 1, REALTIME_GAME_ERROR_CODE_MAX_LENGTH) || !ERROR_CODE_RE.test(v.code)) return false;
  return isStringOfLength(v.message, 1, REALTIME_GAME_ERROR_MESSAGE_MAX_LENGTH);
}

export function isRealtimeGamePongMessage(v: unknown): v is RealtimeGamePongMessage {
  if (!isRecord(v) || !hasKeys(v, REALTIME_GAME_PONG_MESSAGE_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_PONG_MESSAGE_FIELDS)) {
    return false;
  }
  return v.type === "pong";
}

export function isRealtimeGameServerMessage(v: unknown): v is RealtimeGameServerMessage {
  return (
    isRealtimeGameWelcomeMessage(v) ||
    isRealtimeGameQuestionMessage(v) ||
    isRealtimeGameAnswerResultMessage(v) ||
    isRealtimeGameFinalizeStatusMessage(v) ||
    isRealtimeGameTerminatedMessage(v) ||
    isRealtimeGameErrorMessage(v) ||
    isRealtimeGamePongMessage(v)
  );
}

const SERVER_ITEM_REQUIRED_FIELDS = REALTIME_GAME_SERVER_ITEM_FIELDS.filter((f) => f !== "questionId");

export function isRealtimeGameServerItem(v: unknown): v is RealtimeGameServerItem {
  if (!isRecord(v) || !hasKeys(v, SERVER_ITEM_REQUIRED_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_SERVER_ITEM_FIELDS)) {
    return false;
  }
  if (!isItemBase(v)) return false;
  return isIntInRange(v.correctIndex, 0, REALTIME_GAME_CORRECT_INDEX_MAX);
}

export function isRealtimeGameCheckpoint(v: unknown): v is RealtimeGameCheckpoint {
  if (!isRecord(v) || !hasKeys(v, REALTIME_GAME_CHECKPOINT_FIELDS) || !hasOnlyKeys(v, REALTIME_GAME_CHECKPOINT_FIELDS)) {
    return false;
  }
  if (!isUuid(v.sessionId) || !isUuid(v.userId)) return false;
  if (v.mode !== "hizli-tur") return false;
  if (!isGameCoreFinalizeScope(v.scope)) return false;
  if (!isStringOfLength(v.scopeLabel, 1, REALTIME_GAME_LABEL_MAX_LENGTH)) return false;
  if (typeof v.resumeTokenHash !== "string" || !SHA256_HEX_RE.test(v.resumeTokenHash)) return false;
  if (!isGameCoreIsoDateTime(v.expiresAt) || !isGameCoreIsoDateTime(v.checkpointedAt)) return false;
  if (!isIntInRange(v.currentIndex, 0, REALTIME_GAME_MAX_ITEMS)) return false;
  if (!isIntInRange(v.combo, 0, REALTIME_GAME_SMALLINT_MAX)) return false;
  if (!isIntInRange(v.score, 0, REALTIME_GAME_INT_MAX)) return false;
  if (!Array.isArray(v.items) || v.items.length < 1 || v.items.length > REALTIME_GAME_MAX_ITEMS) return false;
  if (!v.items.every(isRealtimeGameServerItem)) return false;
  if (!isGameCoreFinalizeEvidence(v.evidence)) return false;
  return typeof v.status === "string" && CHECKPOINT_STATUS_SET.has(v.status);
}
