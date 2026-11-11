/**
 * @fileoverview The ONE row → `InsightLiveState` mapping of the W4-N Analytics projection source
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2). Shared by the `insight.changed` materializer, the change
 * emitter (before / after comparison) and the `analytics.getInsightSnapshot` query, so an event payload and a snapshot
 * insight can never drift apart.
 *
 * Only the declared contract field set is ever selected / copied: no `rule_key`, `dedupe_key` or `updated_at`.
 *
 * Wire forms:
 *  - `createdAt` is the stored `created_at` in UTC with MICROSECONDS (`…T12:34:56.123456Z`), so it stays an exact
 *    ordering tie-breaker and an exact keyset position (a JS `Date` would cut it to milliseconds);
 *  - ids are lower-case UUID text.
 *
 * LEGACY DATA DEGRADES, NEVER BLOCKS (W4-L D8, binding for W4-N). Rows the owner database can hold but the contract
 * cannot carry never make a write or a snapshot fail; the owner's rows are never modified. The contract's tombstone
 * means "removed" only (W4-N §6), so every STORED insight must stay representable as a live state:
 *  - `title` / `body` (`TEXT NOT NULL`, unbounded) longer than 200 / 2000 code points travel as their first 200 / 2000
 *    code points (`Array.from` walks code points, so a surrogate pair is never split); an EMPTY one travels as a fixed
 *    placeholder ({@link INSIGHT_UNTITLED_WIRE_TITLE} / {@link INSIGHT_EMPTY_WIRE_BODY});
 *  - a `subject_id` / `topic_id` (`TEXT`, unbounded) longer than 128 code points carries no usable identity and travels
 *    as `null`; any shorter value (the empty string included) travels unchanged;
 *  - a `created_at` outside `0001-01-01T00:00:00Z .. 9999-12-31T23:59:59.999999Z` (a BC or five-digit year, or
 *    `±infinity`, all of which `TIMESTAMPTZ` accepts) is CLAMPED to the nearest bound in SQL ({@link INSIGHT_WIRE_CREATED_AT_SQL})
 *    — the clamp is monotone, so the snapshot keyset (which orders by the same expression) and the wire value agree.
 * `type` / `severity` / `status` are closed by the owner's CHECK constraints, so they always lie in the contract enums;
 * a violation there would be a corruption and fails loudly (the materializer / snapshot validate every state).
 */

import type postgres from "postgres";
import {
  INSIGHT_BODY_MAX_LENGTH,
  INSIGHT_KEY_MAX_LENGTH,
  INSIGHT_TITLE_MAX_LENGTH,
  type InsightLiveState,
  type InsightSeverity,
  type InsightStatus,
  type InsightType,
} from "@kpss/contracts";

/** A SQL client or an in-flight transaction handle. */
export type InsightStateExecutor = postgres.Sql | postgres.TransactionSql;

/** W4-N legacy rule — the wire title of an insight stored with an empty title (the strip only displays it). */
export const INSIGHT_UNTITLED_WIRE_TITLE = "(başlıksız içgörü)";

/** W4-N legacy rule — the wire body of an insight stored with an empty body. */
export const INSIGHT_EMPTY_WIRE_BODY = "(açıklama yok)";

/**
 * The wire `createdAt` of an `insights` row as a SQL expression: `created_at` clamped into the contract's year range
 * 0001–9999 (infinite values included), in UTC with microseconds and a `Z` suffix. The SAME expression is the snapshot
 * ordering / keyset key, so the event, the snapshot page and the cursor can never disagree.
 */
export const INSIGHT_WIRE_CREATED_AT_SQL =
  `to_char(LEAST(GREATEST(created_at, TIMESTAMPTZ '0001-01-01 00:00:00+00'), ` +
  `TIMESTAMPTZ '9999-12-31 23:59:59.999999+00') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** The clamped `created_at` as a `timestamptz` (the snapshot's ORDER BY / keyset key; same clamp as above). */
export const INSIGHT_ORDER_CREATED_AT_SQL =
  `LEAST(GREATEST(created_at, TIMESTAMPTZ '0001-01-01 00:00:00+00'), TIMESTAMPTZ '9999-12-31 23:59:59.999999+00')`;

/** The select list of an {@link InsightStateRow} (contract fields only). */
export const INSIGHT_STATE_COLUMNS_SQL =
  `id::text AS id, user_id::text AS user_id, type, severity, status, title, body, subject_id, topic_id, ` +
  `${INSIGHT_WIRE_CREATED_AT_SQL} AS created_at`;

export interface InsightStateRow {
  id: string;
  user_id: string;
  type: string;
  severity: string;
  status: string;
  title: string;
  body: string;
  subject_id: string | null;
  topic_id: string | null;
  /** {@link INSIGHT_WIRE_CREATED_AT_SQL}. */
  created_at: string;
}

/** Bound a display text to `max` code points; an empty stored text becomes `placeholder`. */
function wireText(stored: string, max: number, placeholder: string): string {
  if (typeof stored !== "string" || stored.length === 0) return placeholder;
  if (stored.length <= max) return stored; // code points <= UTF-16 units
  const codePoints = Array.from(stored);
  return codePoints.length <= max ? stored : codePoints.slice(0, max).join("");
}

/** W4-N legacy rule — the wire `title` (first 200 code points, placeholder when empty). */
export function insightWireTitle(stored: string): string {
  return wireText(stored, INSIGHT_TITLE_MAX_LENGTH, INSIGHT_UNTITLED_WIRE_TITLE);
}

/** W4-N legacy rule — the wire `body` (first 2000 code points, placeholder when empty). */
export function insightWireBody(stored: string): string {
  return wireText(stored, INSIGHT_BODY_MAX_LENGTH, INSIGHT_EMPTY_WIRE_BODY);
}

/** W4-N legacy rule — a key wider than 128 code points carries no usable identity: `null`. */
export function insightWireKey(stored: string | null | undefined): string | null {
  if (stored === null || stored === undefined) return null;
  const key = String(stored);
  if (key.length <= INSIGHT_KEY_MAX_LENGTH) return key;
  return Array.from(key).length <= INSIGHT_KEY_MAX_LENGTH ? key : null;
}

/** Build the complete live wire state of one insight from its row. */
export function insightStateFromRow(row: InsightStateRow): InsightLiveState {
  return {
    userId: String(row.user_id).toLowerCase(),
    insightId: String(row.id).toLowerCase(),
    deleted: false,
    type: row.type as InsightType,
    severity: row.severity as InsightSeverity,
    status: row.status as InsightStatus,
    title: insightWireTitle(row.title),
    body: insightWireBody(row.body),
    subjectId: insightWireKey(row.subject_id),
    topicId: insightWireKey(row.topic_id),
    createdAt: String(row.created_at),
  };
}

/** True iff two live wire states are identical (every declared field). */
export function sameInsightState(a: InsightLiveState, b: InsightLiveState): boolean {
  return (
    a.userId === b.userId &&
    a.insightId === b.insightId &&
    a.type === b.type &&
    a.severity === b.severity &&
    a.status === b.status &&
    a.title === b.title &&
    a.body === b.body &&
    a.subjectId === b.subjectId &&
    a.topicId === b.topicId &&
    a.createdAt === b.createdAt
  );
}

/** Read the learner's insight rows for `insightIds` (unordered). */
export async function readInsightRowsByIds(
  sql: InsightStateExecutor,
  userId: string,
  insightIds: readonly string[],
): Promise<InsightStateRow[]> {
  if (insightIds.length === 0) return [];
  const rows = await sql.unsafe(
    `SELECT ${INSIGHT_STATE_COLUMNS_SQL} FROM insights WHERE user_id = $1::uuid AND id = ANY($2::uuid[])`,
    [userId, [...insightIds]],
  );
  return rows as unknown as InsightStateRow[];
}

/** Read the learner's live wire states for `insightIds`, keyed by lower-case insight id. */
export async function readInsightStatesByIds(
  sql: InsightStateExecutor,
  userId: string,
  insightIds: readonly string[],
): Promise<Map<string, InsightLiveState>> {
  const out = new Map<string, InsightLiveState>();
  for (const row of await readInsightRowsByIds(sql, userId, insightIds)) {
    const state = insightStateFromRow(row);
    out.set(state.insightId, state);
  }
  return out;
}
