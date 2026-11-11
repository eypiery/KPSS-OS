/**
 * @fileoverview Canonical runtime surface for the W4-O LearnerHome READ MODEL contract
 * (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-O"; PLATFORM_ARCHITECTURE §R5–§R7):
 * the `readApi.getLearnerHome` v1 query (`contracts/schema/queries/read-api.get-learner-home.v1.json`) served by
 * read-api at `GET /v1/internal/learner-home?userId=` to the BFF (caller `core`).
 *
 * The neutral JSON Schema is the source of truth; this hand-written surface is kept equivalent to the RESOLVED schema
 * and parity-locked in `src/__tests__/learner-home-read-model-contract.test.ts` (the services have no `ajv`
 * dependency). The predicates additionally enforce the rules JSON Schema cannot express:
 *  - `sources` lists EVERY {@link LEARNER_HOME_SOURCE_NAMES} entry exactly once, in that order;
 *  - while `preparationId` is `null` every tile is `warming`;
 *  - a tile is `warming` whenever one of its sources ({@link LEARNER_HOME_TILE_SOURCES}) is `WARMING` (§R5.1).
 *
 * Every tile is `{ status: 'ready', value }` or `{ status: 'warming' }` (never a value while warming). The tile values
 * are exactly the dashboard's (`src/app/(app)/dashboard-data.ts`), derived with the ONE shared formula implementation
 * in `./learner-home-metrics.ts`. The request / response / freshness / value objects stay open (tolerant reader).
 */

import type { InsightSeverity } from "./analytics.js";
import type { PlannerTaskStatus, PlannerTaskType } from "./planner.js";
import type { LearnerHomeExamTrend, LearnerHomeProgramStart, LearnerHomeWeekSummary } from "./learner-home-metrics.js";

/** The query name (`x-contract.name`) and its version. */
export const LEARNER_HOME_QUERY_NAME = "readApi.getLearnerHome" as const;
export const LEARNER_HOME_QUERY_VERSION = 1 as const;

/** The internal read route (read-api) and the only caller allowed to use it (the BFF). */
export const LEARNER_HOME_ROUTE_PATH = "/v1/internal/learner-home" as const;
export const LEARNER_HOME_CALLER = "core" as const;

/** The LearnerHome projection sources — exactly the read-api source names, in schema order. */
export const LEARNER_HOME_SOURCE_NAMES = [
  "progress.study_sessions",
  "planner.days",
  "assessment.exams",
  "progress.review_items",
  "analytics.insights",
] as const;
export type LearnerHomeSourceName = (typeof LEARNER_HOME_SOURCE_NAMES)[number];

/** A learner's stream state of one source (read-api `projection_checkpoints.stream_state`), in schema order. */
export const LEARNER_HOME_STREAM_STATES = ["WARMING", "LIVE", "GAP", "QUARANTINED"] as const;
export type LearnerHomeStreamState = (typeof LEARNER_HOME_STREAM_STATES)[number];

/** A tile's status, in schema order. */
export const LEARNER_HOME_TILE_STATUSES = ["ready", "warming"] as const;
export type LearnerHomeTileStatus = (typeof LEARNER_HOME_TILE_STATUSES)[number];

/** Every tile of the read model, in schema order. */
export const LEARNER_HOME_TILE_NAMES = [
  "todayTasks",
  "programStart",
  "weekSummary",
  "atRiskTopics",
  "reviewQueueCount",
  "examTrend",
  "activeInsight",
  "disciplineScore",
  "streak",
] as const;
export type LearnerHomeTileName = (typeof LEARNER_HOME_TILE_NAMES)[number];

/** The sources each tile is composed from; a tile is `warming` while any of them is `WARMING` (§R5.1). */
export const LEARNER_HOME_TILE_SOURCES: { readonly [K in LearnerHomeTileName]: readonly LearnerHomeSourceName[] } = {
  todayTasks: ["planner.days"],
  programStart: ["planner.days"],
  weekSummary: ["planner.days", "progress.study_sessions"],
  atRiskTopics: ["progress.review_items"],
  reviewQueueCount: ["progress.review_items"],
  examTrend: ["assessment.exams"],
  activeInsight: ["analytics.insights"],
  disciplineScore: ["planner.days", "progress.study_sessions"],
  streak: ["planner.days", "progress.study_sessions"],
};

/** Bounds (schema). */
export const LEARNER_HOME_TODAY_TASKS_MAX = 100 as const;
export const LEARNER_HOME_AT_RISK_TOPICS_MAX = 3 as const;
export const LEARNER_HOME_TASK_TITLE_MAX_LENGTH = 200 as const;
export const LEARNER_HOME_INSIGHT_TITLE_MAX_LENGTH = 200 as const;
export const LEARNER_HOME_INSIGHT_BODY_MAX_LENGTH = 2000 as const;
export const LEARNER_HOME_TOPIC_KEY_MAX_LENGTH = 128 as const;

/** One task of today's program day (generated `LearnerHomeTask`). */
export interface LearnerHomeTask {
  id: string;
  /** 1–200 code points. */
  title: string;
  type: PlannerTaskType;
  status: PlannerTaskStatus;
}

/** One due review item of the at-risk tile (generated `LearnerHomeAtRiskTopic`); the BFF renders the label. */
export interface LearnerHomeAtRiskTopic {
  id: string;
  /** At most 128 code points, or `null`. */
  topicId: string | null;
}

/** The insight strip (generated `LearnerHomeActiveInsight`). */
export interface LearnerHomeActiveInsight {
  id: string;
  /** 1–200 code points. */
  title: string;
  /** 1–2000 code points. */
  body: string;
  severity: InsightSeverity;
}

/** The value each tile carries when `ready`. */
export interface LearnerHomeTileValues {
  todayTasks: LearnerHomeTask[];
  programStart: LearnerHomeProgramStart | null;
  weekSummary: LearnerHomeWeekSummary | null;
  atRiskTopics: LearnerHomeAtRiskTopic[];
  reviewQueueCount: number;
  examTrend: LearnerHomeExamTrend | null;
  activeInsight: LearnerHomeActiveInsight | null;
  disciplineScore: number | null;
  streak: number;
}

/** The `warming` tile: no value, never a guess. */
export interface LearnerHomeWarmingTile {
  status: "warming";
}

/** The `ready` tile carrying its value. */
export interface LearnerHomeReadyTile<T> {
  status: "ready";
  value: T;
}

/** A tile: `{ status: 'ready', value }` or `{ status: 'warming' }`. */
export type LearnerHomeTile<T> = LearnerHomeReadyTile<T> | LearnerHomeWarmingTile;

/** Every tile (generated `LearnerHomeTiles`). */
export type LearnerHomeTiles = { [K in LearnerHomeTileName]: LearnerHomeTile<LearnerHomeTileValues[K]> };

/** The freshness of one source (generated `LearnerHomeSourceFreshness`). */
export interface LearnerHomeSourceFreshness {
  source: LearnerHomeSourceName;
  /** Last applied stream sequence, >= 0. */
  watermark: number;
  streamState: LearnerHomeStreamState;
}

/** `readApi.getLearnerHome` request (generated `GetLearnerHomeRequest`). */
export interface LearnerHomeRequest {
  userId: string;
}

/** `readApi.getLearnerHome` response (generated `GetLearnerHomeResponse`). */
export interface LearnerHomeResponse {
  userId: string;
  /** The selected Preparation the tiles are scoped to, or `null` while unresolved (then every tile is `warming`). */
  preparationId: string | null;
  /** >= 1. */
  projectionVersion: number;
  /** RFC 3339 UTC (`Z`), up to microseconds. */
  asOf: string;
  /** Europe/Istanbul calendar date the tiles were computed for. */
  today: string;
  /** Exactly one entry per {@link LEARNER_HOME_SOURCE_NAMES} source, in that order. */
  sources: LearnerHomeSourceFreshness[];
  tiles: LearnerHomeTiles;
}

// ---------------------------------------------------------------------------------------------------------------------
// Composition helpers (read-api)
// ---------------------------------------------------------------------------------------------------------------------

/** The `warming` tile (a frozen singleton). */
export const LEARNER_HOME_WARMING_TILE: LearnerHomeWarmingTile = Object.freeze({ status: "warming" as const });

/** A `ready` tile carrying `value`. */
export function learnerHomeReadyTile<T>(value: T): LearnerHomeReadyTile<T> {
  return { status: "ready", value };
}

/**
 * True iff `tile` must be served `warming`: the Preparation is not resolved, or one of the tile's sources is `WARMING`
 * or absent from `sources` (an unknown state is never guessed). GAP / QUARANTINED serve the last applied state.
 */
export function isLearnerHomeTileWarming(
  tile: LearnerHomeTileName,
  sources: readonly LearnerHomeSourceFreshness[],
  preparationResolved: boolean,
): boolean {
  if (!preparationResolved) return true;
  return LEARNER_HOME_TILE_SOURCES[tile].some((name) => {
    const entry = sources.find((s) => s.source === name);
    return entry === undefined || entry.streamState === "WARMING";
  });
}

/** Lazily computes one tile value; it is only called for a tile that is not warming. */
export type LearnerHomeTileComputers = { readonly [K in LearnerHomeTileName]: () => LearnerHomeTileValues[K] };

/**
 * Composes every tile: `warming` per {@link isLearnerHomeTileWarming}, otherwise `ready` with the value its computer
 * returns. A warming tile's computer is never called (no guess, no wasted read).
 */
export function composeLearnerHomeTiles(
  sources: readonly LearnerHomeSourceFreshness[],
  preparationResolved: boolean,
  computers: LearnerHomeTileComputers,
): LearnerHomeTiles {
  const tile = <K extends LearnerHomeTileName>(name: K): LearnerHomeTile<LearnerHomeTileValues[K]> =>
    isLearnerHomeTileWarming(name, sources, preparationResolved) ? LEARNER_HOME_WARMING_TILE : learnerHomeReadyTile(computers[name]());
  return {
    todayTasks: tile("todayTasks"),
    programStart: tile("programStart"),
    weekSummary: tile("weekSummary"),
    atRiskTopics: tile("atRiskTopics"),
    reviewQueueCount: tile("reviewQueueCount"),
    examTrend: tile("examTrend"),
    activeInsight: tile("activeInsight"),
    disciplineScore: tile("disciplineScore"),
    streak: tile("streak"),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Predicates (schema domain + the predicate-level rules)
// ---------------------------------------------------------------------------------------------------------------------

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const UTC_TIMESTAMP_RE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?Z$/;

const SOURCE_SET: ReadonlySet<unknown> = new Set(LEARNER_HOME_SOURCE_NAMES);
const STREAM_STATE_SET: ReadonlySet<unknown> = new Set(LEARNER_HOME_STREAM_STATES);
const TASK_TYPE_SET: ReadonlySet<unknown> = new Set<PlannerTaskType>([
  "konu_calisma",
  "soru_cozumu",
  "tekrar",
  "deneme",
  "deneme_analizi",
  "yanlis_analizi",
]);
const TASK_STATUS_SET: ReadonlySet<unknown> = new Set<PlannerTaskStatus>(["bekliyor", "tamamlandi", "devredildi", "iptal"]);
const SEVERITY_SET: ReadonlySet<unknown> = new Set<InsightSeverity>(["bilgi", "uyari", "kritik"]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function has(o: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(o, key);
}

function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function isNonNegativeInt(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

/** String length in Unicode code points (the JSON Schema measure). */
function isStringOfLength(v: unknown, min: number, max: number): v is string {
  if (typeof v !== "string") return false;
  if (min <= 1 && v.length >= min && v.length <= max) return true;
  const n = Array.from(v).length;
  return n >= min && n <= max;
}

function isCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day <= daysInMonth;
}

/** True iff `value` is a real calendar date `YYYY-MM-DD` (the schema's `IsoDate`). */
export function isLearnerHomeIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const d = ISO_DATE_RE.exec(value);
  return d !== null && isCalendarDate(Number(d[1]), Number(d[2]), Number(d[3]));
}

/** True iff `value` is a valid `asOf`: RFC 3339 UTC `YYYY-MM-DDTHH:MM:SS[.f{1,6}]Z` on a real calendar date. */
export function isLearnerHomeUtcTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = UTC_TIMESTAMP_RE.exec(value);
  return m !== null && isLearnerHomeIsoDate(m[1]);
}

/** True iff `value` is a valid `GetLearnerHomeRequest`. */
export function isLearnerHomeRequest(value: unknown): value is LearnerHomeRequest {
  return isRecord(value) && isUuid(value.userId);
}

/** True iff `value` is a valid `LearnerHomeSourceFreshness`. */
export function isLearnerHomeSourceFreshness(value: unknown): value is LearnerHomeSourceFreshness {
  if (!isRecord(value)) return false;
  return SOURCE_SET.has(value.source) && isNonNegativeInt(value.watermark) && STREAM_STATE_SET.has(value.streamState);
}

function isTask(v: unknown): v is LearnerHomeTask {
  if (!isRecord(v)) return false;
  return (
    isUuid(v.id) &&
    isStringOfLength(v.title, 1, LEARNER_HOME_TASK_TITLE_MAX_LENGTH) &&
    TASK_TYPE_SET.has(v.type) &&
    TASK_STATUS_SET.has(v.status)
  );
}

function isProgramStart(v: unknown): v is LearnerHomeProgramStart {
  if (!isRecord(v)) return false;
  return typeof v.startsInDays === "number" && Number.isSafeInteger(v.startsInDays) && v.startsInDays >= 1 && isLearnerHomeIsoDate(v.startDate);
}

const WEEK_SUMMARY_FIELDS = [
  "tasksCompleted",
  "tasksTotal",
  "tasksCarried",
  "questionsActual",
  "questionsTarget",
  "reviewsDone",
  "reviewsDue",
] as const;

function isWeekSummary(v: unknown): v is LearnerHomeWeekSummary {
  if (!isRecord(v)) return false;
  return WEEK_SUMMARY_FIELDS.every((f) => isNonNegativeInt(v[f]));
}

function isAtRiskTopic(v: unknown): v is LearnerHomeAtRiskTopic {
  if (!isRecord(v) || !has(v, "topicId")) return false;
  return isUuid(v.id) && (v.topicId === null || isStringOfLength(v.topicId, 0, LEARNER_HOME_TOPIC_KEY_MAX_LENGTH));
}

function isExamTrend(v: unknown): v is LearnerHomeExamTrend {
  if (!isRecord(v) || !has(v, "previousNet")) return false;
  const isNumber = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
  return isNumber(v.latestNet) && (v.previousNet === null || isNumber(v.previousNet));
}

function isActiveInsight(v: unknown): v is LearnerHomeActiveInsight {
  if (!isRecord(v)) return false;
  return (
    isUuid(v.id) &&
    isStringOfLength(v.title, 1, LEARNER_HOME_INSIGHT_TITLE_MAX_LENGTH) &&
    isStringOfLength(v.body, 1, LEARNER_HOME_INSIGHT_BODY_MAX_LENGTH) &&
    SEVERITY_SET.has(v.severity)
  );
}

const TILE_VALUE_GUARDS: { readonly [K in LearnerHomeTileName]: (v: unknown) => boolean } = {
  todayTasks: (v) => Array.isArray(v) && v.length <= LEARNER_HOME_TODAY_TASKS_MAX && v.every(isTask),
  programStart: (v) => v === null || isProgramStart(v),
  weekSummary: (v) => v === null || isWeekSummary(v),
  atRiskTopics: (v) => Array.isArray(v) && v.length <= LEARNER_HOME_AT_RISK_TOPICS_MAX && v.every(isAtRiskTopic),
  reviewQueueCount: (v) => isNonNegativeInt(v),
  examTrend: (v) => v === null || isExamTrend(v),
  activeInsight: (v) => v === null || isActiveInsight(v),
  disciplineScore: (v) => v === null || (isNonNegativeInt(v) && v <= 100),
  streak: (v) => isNonNegativeInt(v),
};

/** True iff `value` is a valid tile `name`: `{ status: 'ready', value }` with a valid value, or `{ status: 'warming' }` without one. */
export function isLearnerHomeTile<K extends LearnerHomeTileName>(name: K, value: unknown): value is LearnerHomeTile<LearnerHomeTileValues[K]> {
  if (!isRecord(value)) return false;
  if (value.status === "warming") return !has(value, "value");
  if (value.status === "ready") return has(value, "value") && TILE_VALUE_GUARDS[name](value.value);
  return false;
}

/** True iff `value` is a valid `LearnerHomeTiles` (every tile present and valid). */
export function isLearnerHomeTiles(value: unknown): value is LearnerHomeTiles {
  if (!isRecord(value)) return false;
  return LEARNER_HOME_TILE_NAMES.every((name) => has(value, name) && isLearnerHomeTile(name, value[name]));
}

/**
 * True iff `value` is a valid `GetLearnerHomeResponse` — the schema domain PLUS the predicate-level rules: `sources`
 * is every source exactly once in {@link LEARNER_HOME_SOURCE_NAMES} order; with `preparationId: null` every tile is
 * warming; a tile with a WARMING source is warming.
 */
export function isLearnerHomeResponse(value: unknown): value is LearnerHomeResponse {
  if (!isRecord(value)) return false;
  if (!isUuid(value.userId)) return false;
  if (!has(value, "preparationId") || (value.preparationId !== null && !isUuid(value.preparationId))) return false;
  if (typeof value.projectionVersion !== "number" || !Number.isSafeInteger(value.projectionVersion) || value.projectionVersion < 1) return false;
  if (!isLearnerHomeUtcTimestamp(value.asOf) || !isLearnerHomeIsoDate(value.today)) return false;
  const sources = value.sources;
  if (!Array.isArray(sources) || sources.length !== LEARNER_HOME_SOURCE_NAMES.length) return false;
  if (!sources.every((s, i) => isLearnerHomeSourceFreshness(s) && s.source === LEARNER_HOME_SOURCE_NAMES[i])) return false;
  if (!isLearnerHomeTiles(value.tiles)) return false;
  const tiles = value.tiles;
  const resolved = value.preparationId !== null;
  const typedSources = sources as LearnerHomeSourceFreshness[];
  return LEARNER_HOME_TILE_NAMES.every(
    (name) => !isLearnerHomeTileWarming(name, typedSources, resolved) || tiles[name].status === "warming",
  );
}
