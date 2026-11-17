/**
 * @fileoverview Canonical runtime surface of the W11-C `game.session.completed` v1 event
 * (`contracts/schema/events/game-session-completed.v1.json`; WAVE11_EXECUTION_BRIEF §4 "W11-C", D-W11-12).
 *
 * The neutral JSON Schema is the source of truth; this hand-written surface is parity-locked to the RESOLVED schema in
 * `src/__tests__/game-session-completed-contract.test.ts` and at compile time in `neutral-parity.ts`.
 *
 * Emitted by Game Core exactly once per session, after the `FinalizeGameSession` commit, through the game outbox
 * (W11-G) and the game platform relay (W11-R, off by default) onto `platform_event_backbone`. The wire name equals
 * the existing `EVENT_TYPES.GAME_SESSION_COMPLETED`. The payload is CLOSED.
 *
 * Name note: the legacy, never-produced `GameSessionCompletedEventPayload` of game.ts (with `scope` / `accuracy`) is
 * NOT this contract; the v1 payload type here is {@link GameSessionCompletedV1Payload}.
 */

import type { EnrichedEventEnvelope } from "./events.js";
import { EVENT_TYPES, isEnrichedEventEnvelope } from "./events.js";

/** The semantic event type (= `EVENT_TYPES.GAME_SESSION_COMPLETED`). */
export const GAME_SESSION_COMPLETED_EVENT_TYPE = EVENT_TYPES.GAME_SESSION_COMPLETED;
/** The v1 contract MAJOR (`x-contract.version` / `envelopeMajor`). */
export const GAME_SESSION_COMPLETED_V1_CONTRACT_MAJOR = 1 as const;
/** The envelope version a v1 producer stamps. */
export const GAME_SESSION_COMPLETED_V1_EVENT_VERSION = "1.0.0" as const;
/** The aggregate kind; `aggregateId` = `payload.sessionId`. */
export const GAME_SESSION_COMPLETED_AGGREGATE_TYPE = "game-session" as const;
/** The producer identity Game Core stamps (`x-contract.producer`). */
export const GAME_SESSION_COMPLETED_PRODUCER = "kpss-game-api" as const;
/** The game modes (schema `GameSessionCompletedMode`). */
export const GAME_SESSION_COMPLETED_MODES = ["hizli-tur"] as const;
/** The declared (and only permitted) payload keys, in schema order. */
export const GAME_SESSION_COMPLETED_PAYLOAD_FIELDS = [
  "sessionId",
  "userId",
  "mode",
  "finalizationVersion",
  "totalScore",
  "correctCount",
  "wrongCount",
  "isPerfect",
  "durationMs",
  "completedAt",
] as const;

/** The CLOSED v1 payload. */
export interface GameSessionCompletedV1Payload {
  sessionId: string;
  userId: string;
  mode: (typeof GAME_SESSION_COMPLETED_MODES)[number];
  finalizationVersion: number;
  totalScore: number;
  correctCount: number;
  wrongCount: number;
  isPerfect: boolean;
  durationMs: number;
  completedAt: string;
}

/** A concrete `game.session.completed` v1 event (strict enriched envelope, v1-narrowed). */
export type GameSessionCompletedV1Event = EnrichedEventEnvelope<GameSessionCompletedV1Payload> & {
  type: typeof GAME_SESSION_COMPLETED_EVENT_TYPE;
  payload: GameSessionCompletedV1Payload;
  aggregateType: typeof GAME_SESSION_COMPLETED_AGGREGATE_TYPE;
  aggregateId: string;
};

const INT_MAX = 2147483647;
const SMALLINT_MAX = 32767;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const LINEAGE_RE = /^[A-Za-z0-9_-]{1,64}$/;
const PRODUCER_RE = /^[a-z][a-z0-9-]{0,63}$/;
const V1_VERSION_RE = /^1\.\d+\.\d+$/;
const ISO_DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isIntInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}

function isIsoDateTime(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = ISO_DATE_TIME_RE.exec(v);
  if (!m) return false;
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number) as [number, number, number, number, number, number];
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
  return day <= dim && hour <= 23 && minute <= 59 && second <= 60;
}

/** True iff `v` is a valid CLOSED v1 payload. */
export function isGameSessionCompletedV1Payload(v: unknown): v is GameSessionCompletedV1Payload {
  if (!isRecord(v)) return false;
  const keys = Object.keys(v);
  if (keys.length !== GAME_SESSION_COMPLETED_PAYLOAD_FIELDS.length) return false;
  if (!keys.every((k) => (GAME_SESSION_COMPLETED_PAYLOAD_FIELDS as readonly string[]).includes(k))) return false;
  if (typeof v.sessionId !== "string" || !UUID_RE.test(v.sessionId)) return false;
  if (typeof v.userId !== "string" || !UUID_RE.test(v.userId)) return false;
  if (!(GAME_SESSION_COMPLETED_MODES as readonly unknown[]).includes(v.mode)) return false;
  if (!isIntInRange(v.finalizationVersion, 1, INT_MAX)) return false;
  if (!isIntInRange(v.totalScore, 0, INT_MAX)) return false;
  if (!isIntInRange(v.correctCount, 0, SMALLINT_MAX)) return false;
  if (!isIntInRange(v.wrongCount, 0, SMALLINT_MAX)) return false;
  if (typeof v.isPerfect !== "boolean") return false;
  if (!isIntInRange(v.durationMs, 0, INT_MAX)) return false;
  return isIsoDateTime(v.completedAt);
}

/**
 * STRICT validation of a concrete `game.session.completed` v1 event against the resolved schema domain: a valid M9.2
 * enriched envelope with a UUID `eventId`, type exactly `game.session.completed`, version MAJOR 1 (<= 16 chars),
 * bounded `traceId` / `producer`, aggregateType `game-session`, a UUID `aggregateId` and a valid closed payload.
 * The cross-field rule `aggregateId === payload.sessionId` is checked by
 * {@link hasGameSessionCompletedAggregateIdentity}, not here (JSON Schema cannot express it).
 */
export function validateGameSessionCompletedV1Event(event: unknown): event is GameSessionCompletedV1Event {
  if (!isEnrichedEventEnvelope<GameSessionCompletedV1Payload>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (typeof e.eventId !== "string" || !UUID_RE.test(e.eventId)) return false;
  if (e.type !== GAME_SESSION_COMPLETED_EVENT_TYPE) return false;
  if (typeof e.version !== "string" || e.version.length > 16 || !V1_VERSION_RE.test(e.version)) return false;
  if (!isIsoDateTime(e.occurredAt)) return false;
  if (typeof e.traceId !== "string" || !LINEAGE_RE.test(e.traceId)) return false;
  if (typeof e.producer !== "string" || !PRODUCER_RE.test(e.producer)) return false;
  if (e.aggregateType !== GAME_SESSION_COMPLETED_AGGREGATE_TYPE) return false;
  if (typeof e.aggregateId !== "string" || !UUID_RE.test(e.aggregateId)) return false;
  return isGameSessionCompletedV1Payload(e.payload);
}

/** The producer-side cross-field rule: the aggregate is the finalized session. */
export function hasGameSessionCompletedAggregateIdentity(event: GameSessionCompletedV1Event): boolean {
  return event.aggregateId === event.payload.sessionId;
}
