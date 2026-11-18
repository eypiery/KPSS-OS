/**
 * @fileoverview W7-B — the ONE T22 projection of the five Progress learner datasets (WAVE7_EXECUTION_BRIEF T19, T22,
 * C31, C32, D-W7-26, D-W7-27).
 *
 * Both readers of legacy rows for Wave 7 use exactly this file, so they cannot diverge:
 *  - the baseline route `progress.get-learning-baseline` v1 (W7-B, R1: `adapters/learning-baseline-source.ts`), which
 *    returns RAW free text and the raw `mastery_components::text`;
 *  - the five producer facts (W7-P, R2: `events/materialize-*.ts`, importing this file read-only), which carry free
 *    text and `mastery_components` only as digests.
 * `snapshot@W == replay(1..W)` in canonical mirror form therefore holds by construction.
 *
 * T22 rules, applied here and nowhere else:
 *  (a) enum-like VARCHAR(24) columns (`sr_items.ref_type` / `status`, `wrong_answers.difficulty` / `status`,
 *      `sr_reviews.result`) are open strings of 0–24 code points carrying the RAW value, the empty string included. No
 *      placeholder, no closed set. Other VARCHAR(n) keys (`topic_id`, `subject_id`) are 0–n code-point strings.
 *  (b) SMALLINT columns keep the full −32 768..32 767 range: no CHECK range is assumed (every table is
 *      `CREATE TABLE IF NOT EXISTS`, so a pre-CHECK table can hold an off-ladder step or a negative count).
 *  (c) DATE / TIMESTAMPTZ columns are computed IN SQL as fixed-width text (`to_char`, independent of `DateStyle`);
 *      TIMESTAMPTZ at MICROSECOND precision in UTC. A value with no ISO form (BC, a year above 9999, ±infinity) becomes
 *      the literal token `"UNREPRESENTABLE"`. NULL stays NULL.
 *  (d) free text (`study_sessions.source`, `wrong_answers.source`, `wrong_answers.correct_reasoning`) and
 *      `mastery_components` (its PostgreSQL `::text` rendering) become a `TextDigest` in a fact; `wrong_answers.tags`
 *      a `TagsDigest`; `photo_path` is reduced to `hasPhoto` everywhere. `wrong_answers.tags` is projected as
 *      `to_jsonb(tags)::text` so every value a `TEXT[]` column holds (multi-dimensional, NULL elements) is a
 *      {@link LegacyTags} value: no user-importable tags value can fail a baseline page or a legacy write.
 * Values outside these domains (a driver returning something the column cannot hold) fail closed with
 * {@link LegacyValueError}; nothing is clamped, dropped or invented.
 *
 * The neutral types are W7-C's (`@kpss/contracts` `learning-text-digest`, `learning-baseline-snapshot`). Until W7-C's
 * registration commit lands they are declared here with the shapes the brief fixes (§4 W7-C); the field names below are
 * the binding check at the R1 window gate.
 */

import { createHash } from "node:crypto";
import { canonicalJsonStringify } from "../events/canonical-json.js";

// ---------------------------------------------------------------------------------------------------------------------
// Legacy value types (T22)
// ---------------------------------------------------------------------------------------------------------------------

/** The token for a DATE / TIMESTAMPTZ value with no ISO-8601 form (BC, year > 9999, ±infinity). */
export const LEGACY_UNREPRESENTABLE = "UNREPRESENTABLE";

export const LEGACY_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Fixed-width UTC ISO-8601 with MICROSECONDS (the full TIMESTAMPTZ precision). */
export const LEGACY_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
export const LEGACY_SMALLINT_MIN = -32768;
export const LEGACY_SMALLINT_MAX = 32767;

/** `^\d{4}-\d{2}-\d{2}$` or {@link LEGACY_UNREPRESENTABLE}. */
export type LegacyDate = string;
/** `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$` or {@link LEGACY_UNREPRESENTABLE}. */
export type LegacyTimestamp = string;

export interface TextDigest {
  /** Lowercase hex sha256 of the UTF-8 bytes. */
  readonly sha256: string;
  /** UTF-8 byte count. */
  readonly length: number;
}

export interface TagsDigest {
  /** Lowercase hex sha256 of the UTF-8 bytes of the canonical JSON array (array order kept). */
  readonly sha256: string;
  /** Number of leaf elements (PostgreSQL `cardinality(tags)`, NULL elements included); the array length for a flat array. */
  readonly count: number;
}

/**
 * One element of a `wrong_answers.tags` value: a text, a SQL NULL element (JSON `null`, distinct from the text "NULL"),
 * or a sub-array (`TEXT[]` also holds multi-dimensional arrays).
 */
export type LegacyTagsElement = string | null | readonly LegacyTagsElement[];

/**
 * A `wrong_answers.tags` value exactly as PostgreSQL's `to_jsonb(tags)` renders it (T22): any value a `TEXT[]` column
 * can hold — flat or multi-dimensional (rectangular, ≤ 6 dimensions), NULL elements included — is a valid value, so no
 * user-writable row fails the read or a fact. Only the array lower bounds (`'[0:1]={a,b}'`) have no JSON form and are
 * not carried; the elements, their order, nesting and NULLs are exact. The common case is a flat array of strings.
 */
export type LegacyTags = readonly LegacyTagsElement[];

/** A legacy row value outside the column's domain: a driver / schema bug, never legacy data. Fails the read. */
export class LegacyValueError extends Error {
  readonly code = "LEGACY_VALUE_OUT_OF_DOMAIN";
  constructor(field: string, detail: string) {
    super(`learning legacy value out of domain: ${field} (${detail})`);
    this.name = "LegacyValueError";
  }
}

const codePoints = (s: string): number => [...s].length;

function legacyString(field: string, value: unknown, max: number): string {
  if (typeof value !== "string") throw new LegacyValueError(field, `expected a string, got ${value === null ? "null" : typeof value}`);
  if (codePoints(value) > max) throw new LegacyValueError(field, `more than ${max} code points`);
  return value;
}

/** VARCHAR(24) enum-like column: the raw value, 0–24 code points, empty allowed (T22 a). */
export function legacyCode24(field: string, value: unknown): string {
  return legacyString(field, value, 24);
}

/** VARCHAR(128) key column (`topic_id`, `subject_id`): the raw value, 0–128 code points. */
export function legacyKey128(field: string, value: unknown): string {
  return legacyString(field, value, 128);
}

export function legacyKey128OrNull(field: string, value: unknown): string | null {
  return value === null || value === undefined ? null : legacyKey128(field, value);
}

/** SMALLINT column: an integer in −32 768..32 767, exact (T22 b). */
export function legacySmallint(field: string, value: unknown): number {
  const n = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
  if (typeof n !== "number" || !Number.isInteger(n) || n < LEGACY_SMALLINT_MIN || n > LEGACY_SMALLINT_MAX) {
    throw new LegacyValueError(field, `not a SMALLINT: ${String(value)}`);
  }
  return n;
}

export function legacySmallintOrNull(field: string, value: unknown): number | null {
  return value === null || value === undefined ? null : legacySmallint(field, value);
}

/** A DATE column already projected by {@link legacyDateSql}. */
export function legacyDate(field: string, value: unknown): LegacyDate {
  if (typeof value === "string" && (value === LEGACY_UNREPRESENTABLE || LEGACY_DATE_RE.test(value))) return value;
  throw new LegacyValueError(field, `not a projected legacy date: ${String(value)}`);
}

/** A TIMESTAMPTZ column already projected by {@link legacyTimestampSql}. */
export function legacyTimestamp(field: string, value: unknown): LegacyTimestamp {
  if (typeof value === "string" && (value === LEGACY_UNREPRESENTABLE || LEGACY_TIMESTAMP_RE.test(value))) return value;
  throw new LegacyValueError(field, `not a projected legacy timestamp: ${String(value)}`);
}

export function legacyTimestampOrNull(field: string, value: unknown): LegacyTimestamp | null {
  return value === null || value === undefined ? null : legacyTimestamp(field, value);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function legacyUuid(field: string, value: unknown): string {
  if (typeof value === "string" && UUID_RE.test(value)) return value;
  throw new LegacyValueError(field, `not a lowercase uuid text: ${String(value)}`);
}

export function legacyUuidOrNull(field: string, value: unknown): string | null {
  return value === null || value === undefined ? null : legacyUuid(field, value);
}

function legacyBoolean(field: string, value: unknown): boolean {
  if (typeof value === "boolean") return value;
  throw new LegacyValueError(field, `not a boolean: ${String(value)}`);
}

function legacyText(field: string, value: unknown): string {
  if (typeof value === "string") return value;
  throw new LegacyValueError(field, `not a text value: ${value === null ? "null" : typeof value}`);
}

function legacyTextOrNull(field: string, value: unknown): string | null {
  return value === null || value === undefined ? null : legacyText(field, value);
}

/** PostgreSQL's MAXDIM: a `TEXT[]` value has at most 6 dimensions. */
const LEGACY_TAGS_MAX_DIMENSIONS = 6;

/**
 * True iff `value` is a JSON rendering of a PostgreSQL `TEXT[]` value: an array whose leaves are strings or null, of
 * uniform depth 1..6, rectangular (siblings of equal length), with an empty array only at the top level (`'{}'`).
 */
export function isLegacyTags(value: unknown): value is LegacyTags {
  if (!Array.isArray(value)) return false;
  if (value.length === 0) return true;
  // The shape is fixed by the first path; every element must then conform to it (rectangular, uniform depth).
  const shape: number[] = [];
  for (let v: unknown = value; Array.isArray(v); v = v[0]) {
    if (v.length === 0 || shape.length === LEGACY_TAGS_MAX_DIMENSIONS) return false;
    shape.push(v.length);
  }
  const conforms = (v: unknown, depth: number): boolean =>
    depth === shape.length
      ? v === null || typeof v === "string"
      : Array.isArray(v) && v.length === shape[depth] && v.every((e) => conforms(e, depth + 1));
  return conforms(value, 0);
}

/** Leaf count of a {@link LegacyTags} value (PostgreSQL `cardinality`), NULL elements included. */
export function legacyTagsCardinality(tags: LegacyTags): number {
  return tags.reduce<number>((n, e) => n + (Array.isArray(e) ? legacyTagsCardinality(e as LegacyTags) : 1), 0);
}

/** `wrong_answers.tags` already projected by {@link legacyWrongAnswerSelectSql} as `to_jsonb(tags)::text`. */
function legacyTags(field: string, value: unknown): LegacyTags {
  if (typeof value !== "string") throw new LegacyValueError(field, `not a projected text[] rendering: ${value === null ? "null" : typeof value}`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new LegacyValueError(field, "not a projected text[] rendering: invalid JSON");
  }
  if (!isLegacyTags(parsed)) throw new LegacyValueError(field, "not a text[] value");
  return parsed;
}

/** BIGINT rendered as decimal text by SQL (`::text`), kept as text so no value above 2^53 is rounded. */
function legacyBigintText(field: string, value: unknown): string {
  if (typeof value === "string" && /^-?\d{1,19}$/.test(value)) return value;
  throw new LegacyValueError(field, `not a BIGINT text: ${String(value)}`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Digests (T19)
// ---------------------------------------------------------------------------------------------------------------------

export function textDigest(text: string): TextDigest {
  const bytes = Buffer.from(text, "utf8");
  return { sha256: createHash("sha256").update(bytes).digest("hex"), length: bytes.length };
}

export function textDigestOrNull(text: string | null): TextDigest | null {
  return text === null ? null : textDigest(text);
}

export function tagsDigest(tags: LegacyTags): TagsDigest {
  return { sha256: createHash("sha256").update(Buffer.from(canonicalJsonStringify(tags), "utf8")).digest("hex"), count: legacyTagsCardinality(tags) };
}

/** Digest of PostgreSQL's `mastery_components::text` rendering (C32): the bytes the producer and the baseline both read. */
export function masteryComponentsDigest(masteryComponentsText: string | null): TextDigest | null {
  return textDigestOrNull(masteryComponentsText);
}

// ---------------------------------------------------------------------------------------------------------------------
// SQL projection text (T22 c) — the only place the date / timestamp / jsonb renderings are written
// ---------------------------------------------------------------------------------------------------------------------

function identifier(column: string): string {
  if (!/^([a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*$/.test(column)) throw new Error(`learning-legacy-values: unsafe column reference "${column}"`);
  return column;
}

/** A DATE column as fixed-width text, `UNREPRESENTABLE` outside 0001-01-01..9999-12-31, NULL kept (W4-N pattern). */
export function legacyDateSql(column: string): string {
  const c = identifier(column);
  return `CASE WHEN ${c} IS NULL THEN NULL WHEN ${c} BETWEEN DATE '0001-01-01' AND DATE '9999-12-31' THEN to_char(${c}, 'YYYY-MM-DD') ELSE '${LEGACY_UNREPRESENTABLE}' END`;
}

/** A TIMESTAMPTZ column as fixed-width UTC text with microseconds, `UNREPRESENTABLE` outside the ISO range, NULL kept. */
export function legacyTimestampSql(column: string): string {
  const c = identifier(column);
  const utc = `(${c} AT TIME ZONE 'UTC')`;
  return (
    `CASE WHEN ${c} IS NULL THEN NULL ` +
    `WHEN ${utc} BETWEEN TIMESTAMP '0001-01-01 00:00:00' AND TIMESTAMP '9999-12-31 23:59:59.999999' ` +
    `THEN to_char(${utc}, 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') ELSE '${LEGACY_UNREPRESENTABLE}' END`
  );
}

/** `mastery_components` as PostgreSQL's deterministic `::text` rendering (C32, D-W7-27). */
export function masteryComponentsTextSql(column: string): string {
  return `${identifier(column)}::text`;
}

const q = (alias: string, column: string): string => (alias ? `${alias}.${column}` : column);

/** Select list of one `study_sessions` row (alias e.g. `s`, or "" for none). Output columns: {@link LegacyStudySessionRow}. */
export function legacyStudySessionSelectSql(alias = ""): string {
  const c = (col: string) => q(alias, col);
  return [
    `${c("id")}::text AS id`,
    `${c("user_id")}::text AS user_id`,
    `${legacyDateSql(c("date"))} AS date`,
    `${c("subject_id")} AS subject_id`,
    `${c("topic_id")} AS topic_id`,
    `${c("task_id")}::text AS task_id`,
    `${c("question_count")}::int AS question_count`,
    `${c("correct")}::int AS correct`,
    `${c("wrong")}::int AS wrong`,
    `${c("blank")}::int AS blank`,
    `${c("duration_min")}::int AS duration_min`,
    `${c("source")} AS source`,
    `${legacyTimestampSql(c("created_at"))} AS created_at`,
  ].join(", ");
}

/** Select list of one `wrong_answers` row. `photo_path` is never selected, only its presence. */
export function legacyWrongAnswerSelectSql(alias = ""): string {
  const c = (col: string) => q(alias, col);
  return [
    `${c("id")}::text AS id`,
    `${c("user_id")}::text AS user_id`,
    `${c("subject_id")} AS subject_id`,
    `${c("topic_id")} AS topic_id`,
    `(${c("photo_path")} IS NOT NULL) AS has_photo`,
    `${c("source")} AS source`,
    `${c("difficulty")} AS difficulty`,
    `${c("mistake_reason")} AS mistake_reason`,
    `${c("correct_reasoning")} AS correct_reasoning`,
    // jsonb text, parsed in TS: driver-independent, NULL elements stay null (postgres.js reads `{NULL}` as "NULL")
    `to_jsonb(${c("tags")})::text AS tags`,
    `${c("status")} AS status`,
    `${c("consecutive_correct")}::int AS consecutive_correct`,
    `${c("exam_id")}::text AS exam_id`,
    `${legacyTimestampSql(c("created_at"))} AS created_at`,
    `${legacyTimestampSql(c("updated_at"))} AS updated_at`,
  ].join(", ");
}

/** Select list of one `sr_items` row. */
export function legacySrItemSelectSql(alias = ""): string {
  const c = (col: string) => q(alias, col);
  return [
    `${c("id")}::text AS id`,
    `${c("user_id")}::text AS user_id`,
    `${c("ref_type")} AS ref_type`,
    `${c("topic_id")} AS topic_id`,
    `${c("wrong_answer_id")}::text AS wrong_answer_id`,
    `${c("current_step")}::int AS current_step`,
    `${legacyDateSql(c("next_review_date"))} AS next_review_date`,
    `${c("status")} AS status`,
    `${c("lapse_count")}::int AS lapse_count`,
    `${legacyTimestampSql(c("created_at"))} AS created_at`,
    `${legacyTimestampSql(c("updated_at"))} AS updated_at`,
  ].join(", ");
}

/** Select list of one `sr_reviews` row. */
export function legacySrReviewSelectSql(alias = ""): string {
  const c = (col: string) => q(alias, col);
  return [
    `${c("id")}::text AS id`,
    `${c("user_id")}::text AS user_id`,
    `${c("sr_item_id")}::text AS sr_item_id`,
    `${legacyTimestampSql(c("reviewed_at"))} AS reviewed_at`,
    `${c("result")} AS result`,
    `${c("step_before")}::int AS step_before`,
    `${c("step_after")}::int AS step_after`,
  ].join(", ");
}

/** Select list of one `user_topic_progress` row (`mastery_input_version` as BIGINT text). */
export function legacyTopicProgressSelectSql(alias = ""): string {
  const c = (col: string) => q(alias, col);
  return [
    `${c("id")}::text AS id`,
    `${c("user_id")}::text AS user_id`,
    `${c("topic_id")} AS topic_id`,
    `${c("is_completed")} AS is_completed`,
    `${c("mastery_score")}::int AS mastery_score`,
    `${masteryComponentsTextSql(c("mastery_components"))} AS mastery_components_text`,
    `${legacyTimestampSql(c("mastery_calculated_at"))} AS mastery_calculated_at`,
    `${c("mastery_input_version")}::text AS mastery_input_version`,
    `${legacyTimestampSql(c("created_at"))} AS created_at`,
    `${legacyTimestampSql(c("updated_at"))} AS updated_at`,
  ].join(", ");
}

// ---------------------------------------------------------------------------------------------------------------------
// Raw projected rows (what the select lists above return)
// ---------------------------------------------------------------------------------------------------------------------

export type LegacyProjectedRow = Record<string, unknown>;

// ---------------------------------------------------------------------------------------------------------------------
// Baseline row shapes (`progress.get-learning-baseline` v1: raw text, `hasPhoto`, `masteryComponentsText`)
// ---------------------------------------------------------------------------------------------------------------------

export interface LearningBaselineStudySession {
  readonly studySessionId: string;
  readonly date: LegacyDate;
  readonly subjectId: string;
  readonly topicId: string;
  readonly taskId: string | null;
  readonly questionCount: number;
  readonly correct: number;
  readonly wrong: number;
  readonly blank: number;
  readonly durationMin: number | null;
  readonly source: string | null;
  readonly createdAt: LegacyTimestamp;
}

export interface LearningBaselineWrongAnswer {
  readonly wrongAnswerId: string;
  readonly subjectId: string;
  readonly topicId: string;
  readonly hasPhoto: boolean;
  readonly source: string | null;
  readonly difficulty: string;
  readonly mistakeReason: string;
  readonly correctReasoning: string;
  readonly tags: LegacyTags;
  readonly status: string;
  readonly consecutiveCorrect: number;
  readonly examId: string | null;
  readonly createdAt: LegacyTimestamp;
  readonly updatedAt: LegacyTimestamp;
}

export interface LearningBaselineSrItem {
  readonly reviewItemId: string;
  readonly refType: string;
  readonly topicId: string | null;
  readonly wrongAnswerId: string | null;
  readonly currentStep: number;
  readonly nextReviewDate: LegacyDate;
  readonly status: string;
  readonly lapseCount: number;
  readonly createdAt: LegacyTimestamp;
  readonly updatedAt: LegacyTimestamp;
}

export interface LearningBaselineSrReview {
  readonly srReviewId: string;
  readonly reviewItemId: string;
  readonly result: string;
  readonly stepBefore: number;
  readonly stepAfter: number;
  readonly reviewedAt: LegacyTimestamp;
}

export interface LearningBaselineTopicProgress {
  readonly progressId: string;
  readonly topicKey: string;
  readonly isCompleted: boolean;
  readonly masteryScore: number;
  readonly masteryComponentsText: string | null;
  readonly masteryCalculatedAt: LegacyTimestamp | null;
  /** BIGINT as decimal text (lossless). */
  readonly masteryInputVersion: string;
  readonly createdAt: LegacyTimestamp;
  readonly updatedAt: LegacyTimestamp;
}

export interface LearningBaselineWatermark {
  readonly studySessionStream: number;
  readonly reviewItemStream: number;
  readonly learningFactStream: number;
}

export interface LearningBaselineLearner {
  readonly userId: string;
  readonly watermark: LearningBaselineWatermark;
  readonly studySessions: readonly LearningBaselineStudySession[];
  readonly wrongAnswers: readonly LearningBaselineWrongAnswer[];
  readonly srItems: readonly LearningBaselineSrItem[];
  readonly srReviews: readonly LearningBaselineSrReview[];
  readonly topicProgress: readonly LearningBaselineTopicProgress[];
}

export interface LearningBaselineRequest {
  readonly afterUserId?: string;
  readonly limit: number;
}

export interface LearningBaselinePage {
  readonly learners: readonly LearningBaselineLearner[];
  readonly nextAfterUserId: string | null;
}

export const LEARNING_BASELINE_MIN_LIMIT = 1;
export const LEARNING_BASELINE_MAX_LIMIT = 20;

/**
 * The baseline capability (PostgreSQL only): one `REPEATABLE READ READ ONLY` transaction per page, ascending uuid keyset,
 * the five datasets of each learner plus the three stream positions read in the same cut.
 */
export interface LearningBaselineSource {
  getLearningBaselinePage(request: LearningBaselineRequest): Promise<LearningBaselinePage>;
}

export function toBaselineStudySession(r: LegacyProjectedRow): LearningBaselineStudySession {
  return {
    studySessionId: legacyUuid("study_sessions.id", r.id),
    date: legacyDate("study_sessions.date", r.date),
    subjectId: legacyKey128("study_sessions.subject_id", r.subject_id),
    topicId: legacyKey128("study_sessions.topic_id", r.topic_id),
    taskId: legacyUuidOrNull("study_sessions.task_id", r.task_id),
    questionCount: legacySmallint("study_sessions.question_count", r.question_count),
    correct: legacySmallint("study_sessions.correct", r.correct),
    wrong: legacySmallint("study_sessions.wrong", r.wrong),
    blank: legacySmallint("study_sessions.blank", r.blank),
    durationMin: legacySmallintOrNull("study_sessions.duration_min", r.duration_min),
    source: legacyTextOrNull("study_sessions.source", r.source),
    createdAt: legacyTimestamp("study_sessions.created_at", r.created_at),
  };
}

export function toBaselineWrongAnswer(r: LegacyProjectedRow): LearningBaselineWrongAnswer {
  return {
    wrongAnswerId: legacyUuid("wrong_answers.id", r.id),
    subjectId: legacyKey128("wrong_answers.subject_id", r.subject_id),
    topicId: legacyKey128("wrong_answers.topic_id", r.topic_id),
    hasPhoto: legacyBoolean("wrong_answers.has_photo", r.has_photo),
    source: legacyTextOrNull("wrong_answers.source", r.source),
    difficulty: legacyCode24("wrong_answers.difficulty", r.difficulty),
    mistakeReason: legacyString("wrong_answers.mistake_reason", r.mistake_reason, 128),
    correctReasoning: legacyText("wrong_answers.correct_reasoning", r.correct_reasoning),
    tags: legacyTags("wrong_answers.tags", r.tags),
    status: legacyCode24("wrong_answers.status", r.status),
    consecutiveCorrect: legacySmallint("wrong_answers.consecutive_correct", r.consecutive_correct),
    examId: legacyUuidOrNull("wrong_answers.exam_id", r.exam_id),
    createdAt: legacyTimestamp("wrong_answers.created_at", r.created_at),
    updatedAt: legacyTimestamp("wrong_answers.updated_at", r.updated_at),
  };
}

export function toBaselineSrItem(r: LegacyProjectedRow): LearningBaselineSrItem {
  return {
    reviewItemId: legacyUuid("sr_items.id", r.id),
    refType: legacyCode24("sr_items.ref_type", r.ref_type),
    topicId: legacyKey128OrNull("sr_items.topic_id", r.topic_id),
    wrongAnswerId: legacyUuidOrNull("sr_items.wrong_answer_id", r.wrong_answer_id),
    currentStep: legacySmallint("sr_items.current_step", r.current_step),
    nextReviewDate: legacyDate("sr_items.next_review_date", r.next_review_date),
    status: legacyCode24("sr_items.status", r.status),
    lapseCount: legacySmallint("sr_items.lapse_count", r.lapse_count),
    createdAt: legacyTimestamp("sr_items.created_at", r.created_at),
    updatedAt: legacyTimestamp("sr_items.updated_at", r.updated_at),
  };
}

export function toBaselineSrReview(r: LegacyProjectedRow): LearningBaselineSrReview {
  return {
    srReviewId: legacyUuid("sr_reviews.id", r.id),
    reviewItemId: legacyUuid("sr_reviews.sr_item_id", r.sr_item_id),
    result: legacyCode24("sr_reviews.result", r.result),
    stepBefore: legacySmallint("sr_reviews.step_before", r.step_before),
    stepAfter: legacySmallint("sr_reviews.step_after", r.step_after),
    reviewedAt: legacyTimestamp("sr_reviews.reviewed_at", r.reviewed_at),
  };
}

export function toBaselineTopicProgress(r: LegacyProjectedRow): LearningBaselineTopicProgress {
  return {
    progressId: legacyUuid("user_topic_progress.id", r.id),
    topicKey: legacyKey128("user_topic_progress.topic_id", r.topic_id),
    isCompleted: legacyBoolean("user_topic_progress.is_completed", r.is_completed),
    masteryScore: legacySmallint("user_topic_progress.mastery_score", r.mastery_score),
    masteryComponentsText: legacyTextOrNull("user_topic_progress.mastery_components", r.mastery_components_text),
    masteryCalculatedAt: legacyTimestampOrNull("user_topic_progress.mastery_calculated_at", r.mastery_calculated_at),
    masteryInputVersion: legacyBigintText("user_topic_progress.mastery_input_version", r.mastery_input_version),
    createdAt: legacyTimestamp("user_topic_progress.created_at", r.created_at),
    updatedAt: legacyTimestamp("user_topic_progress.updated_at", r.updated_at),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Fact `state` shapes (digest form, §4 W7-C) — built FROM the baseline form, so a fact's state and B's baseline row for
// the same legacy row agree field by field (free text → digest, raw codes / SMALLINTs / date tokens unchanged)
// ---------------------------------------------------------------------------------------------------------------------

export interface StudySessionFactState {
  readonly date: LegacyDate;
  readonly subjectId: string;
  readonly topicId: string;
  readonly taskId: string | null;
  readonly questionCount: number;
  readonly correct: number;
  readonly wrong: number;
  readonly blank: number;
  readonly durationMin: number | null;
  readonly source: TextDigest | null;
  readonly createdAt: LegacyTimestamp;
}

export interface WrongAnswerFactState {
  readonly subjectId: string;
  readonly topicId: string;
  readonly source: TextDigest | null;
  readonly difficulty: string;
  readonly mistakeReason: string;
  readonly correctReasoning: TextDigest;
  readonly tags: TagsDigest;
  readonly status: string;
  readonly consecutiveCorrect: number;
  readonly examId: string | null;
  readonly hasPhoto: boolean;
  readonly createdAt: LegacyTimestamp;
  readonly updatedAt: LegacyTimestamp;
}

export interface SrItemFactState {
  readonly refType: string;
  readonly topicId: string | null;
  readonly wrongAnswerId: string | null;
  readonly currentStep: number;
  readonly nextReviewDate: LegacyDate;
  readonly status: string;
  readonly lapseCount: number;
  readonly createdAt: LegacyTimestamp;
  readonly updatedAt: LegacyTimestamp;
}

export interface SrReviewFactReview {
  readonly result: string;
  readonly stepBefore: number;
  readonly stepAfter: number;
  readonly reviewedAt: LegacyTimestamp;
}

export interface TopicProgressFactState {
  readonly isCompleted: boolean;
  readonly masteryScore: number;
  readonly masteryComponents: TextDigest | null;
  readonly masteryCalculatedAt: LegacyTimestamp | null;
  readonly createdAt: LegacyTimestamp;
  readonly updatedAt: LegacyTimestamp;
}

export function studySessionFactState(b: LearningBaselineStudySession): StudySessionFactState {
  return {
    date: b.date,
    subjectId: b.subjectId,
    topicId: b.topicId,
    taskId: b.taskId,
    questionCount: b.questionCount,
    correct: b.correct,
    wrong: b.wrong,
    blank: b.blank,
    durationMin: b.durationMin,
    source: textDigestOrNull(b.source),
    createdAt: b.createdAt,
  };
}

export function wrongAnswerFactState(b: LearningBaselineWrongAnswer): WrongAnswerFactState {
  return {
    subjectId: b.subjectId,
    topicId: b.topicId,
    source: textDigestOrNull(b.source),
    difficulty: b.difficulty,
    mistakeReason: b.mistakeReason,
    correctReasoning: textDigest(b.correctReasoning),
    tags: tagsDigest(b.tags),
    status: b.status,
    consecutiveCorrect: b.consecutiveCorrect,
    examId: b.examId,
    hasPhoto: b.hasPhoto,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

export function srItemFactState(b: LearningBaselineSrItem): SrItemFactState {
  return {
    refType: b.refType,
    topicId: b.topicId,
    wrongAnswerId: b.wrongAnswerId,
    currentStep: b.currentStep,
    nextReviewDate: b.nextReviewDate,
    status: b.status,
    lapseCount: b.lapseCount,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

export function srReviewFactReview(b: LearningBaselineSrReview): SrReviewFactReview {
  return { result: b.result, stepBefore: b.stepBefore, stepAfter: b.stepAfter, reviewedAt: b.reviewedAt };
}

export function topicProgressFactState(b: LearningBaselineTopicProgress): TopicProgressFactState {
  return {
    isCompleted: b.isCompleted,
    masteryScore: b.masteryScore,
    masteryComponents: masteryComponentsDigest(b.masteryComponentsText),
    masteryCalculatedAt: b.masteryCalculatedAt,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Shape predicate of a `progress.get-learning-baseline` v1 page (closed objects, T22 value types, DDL nullability).
// Hand-written from §4 W7-C until W7-C's committed predicate / schema exists; used by the tests as the response check.
// ---------------------------------------------------------------------------------------------------------------------

type Check = (v: unknown) => boolean;
const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const isStr = (max?: number): Check => (v) => typeof v === "string" && (max === undefined || codePoints(v) <= max);
const isUuidText: Check = (v) => typeof v === "string" && UUID_RE.test(v);
const isSmall: Check = (v) => typeof v === "number" && Number.isInteger(v) && v >= LEGACY_SMALLINT_MIN && v <= LEGACY_SMALLINT_MAX;
const isPosition: Check = (v) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const isBool: Check = (v) => typeof v === "boolean";
const isDateTok: Check = (v) => typeof v === "string" && (v === LEGACY_UNREPRESENTABLE || LEGACY_DATE_RE.test(v));
const isTsTok: Check = (v) => typeof v === "string" && (v === LEGACY_UNREPRESENTABLE || LEGACY_TIMESTAMP_RE.test(v));
const orNull = (c: Check): Check => (v) => v === null || c(v);
const isBigintText: Check = (v) => typeof v === "string" && /^-?\d{1,19}$/.test(v);
const isTags: Check = isLegacyTags;

function closed(spec: Record<string, Check>): Check {
  const keys = Object.keys(spec).sort();
  return (v) => isObj(v) && Object.keys(v).sort().join(",") === keys.join(",") && keys.every((k) => spec[k](v[k]));
}
const arrayOf = (c: Check): Check => (v) => Array.isArray(v) && v.every(c);

const isBaselineStudySession = closed({
  studySessionId: isUuidText, date: isDateTok, subjectId: isStr(128), topicId: isStr(128), taskId: orNull(isUuidText),
  questionCount: isSmall, correct: isSmall, wrong: isSmall, blank: isSmall, durationMin: orNull(isSmall), source: orNull(isStr()), createdAt: isTsTok,
});
const isBaselineWrongAnswer = closed({
  wrongAnswerId: isUuidText, subjectId: isStr(128), topicId: isStr(128), hasPhoto: isBool, source: orNull(isStr()), difficulty: isStr(24),
  mistakeReason: isStr(128), correctReasoning: isStr(), tags: isTags, status: isStr(24), consecutiveCorrect: isSmall, examId: orNull(isUuidText),
  createdAt: isTsTok, updatedAt: isTsTok,
});
const isBaselineSrItem = closed({
  reviewItemId: isUuidText, refType: isStr(24), topicId: orNull(isStr(128)), wrongAnswerId: orNull(isUuidText), currentStep: isSmall,
  nextReviewDate: isDateTok, status: isStr(24), lapseCount: isSmall, createdAt: isTsTok, updatedAt: isTsTok,
});
const isBaselineSrReview = closed({
  srReviewId: isUuidText, reviewItemId: isUuidText, result: isStr(24), stepBefore: isSmall, stepAfter: isSmall, reviewedAt: isTsTok,
});
const isBaselineTopicProgress = closed({
  progressId: isUuidText, topicKey: isStr(128), isCompleted: isBool, masteryScore: isSmall, masteryComponentsText: orNull(isStr()),
  masteryCalculatedAt: orNull(isTsTok), masteryInputVersion: isBigintText, createdAt: isTsTok, updatedAt: isTsTok,
});
const isBaselineLearner = closed({
  userId: isUuidText,
  watermark: closed({ studySessionStream: isPosition, reviewItemStream: isPosition, learningFactStream: isPosition }),
  studySessions: arrayOf(isBaselineStudySession),
  wrongAnswers: arrayOf(isBaselineWrongAnswer),
  srItems: arrayOf(isBaselineSrItem),
  srReviews: arrayOf(isBaselineSrReview),
  topicProgress: arrayOf(isBaselineTopicProgress),
});

/** True iff `value` is a well-formed baseline page: closed objects, T22 types, ≤ 20 learners in strictly ascending order. */
export function isLearningBaselinePage(value: unknown): value is LearningBaselinePage {
  if (!closed({ learners: arrayOf(isBaselineLearner), nextAfterUserId: orNull(isUuidText) })(value)) return false;
  const learners = (value as { learners: Array<{ userId: string }> }).learners;
  if (learners.length > LEARNING_BASELINE_MAX_LIMIT) return false;
  for (let i = 1; i < learners.length; i++) if (!(learners[i - 1].userId < learners[i].userId)) return false;
  return true;
}
