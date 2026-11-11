/**
 * @fileoverview The ONE row mapping of a review item (`sr_items` row) to its `review.item.changed` v1 /
 * `progress.getReviewItemSnapshot` v1 state (W4-N, docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1). The event
 * emitter and the snapshot share it, so the stream and the snapshot always agree.
 *
 * Every state read selects the same columns (written out at each call site — the PGlite test adapter cannot splice
 * raw SQL fragments):
 *
 *   id, user_id, ref_type, topic_id, wrong_answer_id, current_step,
 *   CASE WHEN next_review_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
 *        THEN to_char(next_review_date, 'YYYY-MM-DD') END AS next_review_date,
 *   status, lapse_count
 *
 * i.e. the date as fixed-width TEXT computed in SQL (`to_char`, independent of the session `DateStyle`), and NULL for a
 * date the contract cannot carry (BC, a year above 9999, `infinity`). A driver `Date` object is never guessed at.
 *
 * Legacy degradation (binding lesson: any row the owner table can hold yields a contract-valid event and snapshot;
 * the owner's row is never modified):
 *   - an empty `ref_type` / `status` becomes {@link REVIEW_ITEM_TEXT_PLACEHOLDER} (an over-long one cannot exist —
 *     VARCHAR(24) — and would be truncated to 24 code points);
 *   - a `topic_id` longer than 128 code points (impossible — VARCHAR(128)) becomes `null`; an empty one passes through;
 *   - a `wrong_answer_id` that is not a UUID becomes `null`;
 *   - a `lapse_count` outside 0..32767 (SMALLINT may hold a negative value) is clamped into the range;
 *   - an item whose `next_review_date` has no `YYYY-MM-DD` form, or whose `current_step` is not a ladder step (the
 *     CHECK forbids it; only a table that predates the CHECK could hold one), is UNREPRESENTABLE: it is absent from the
 *     snapshot and the stream carries a TOMBSTONE for it (W4-M §6 D2: "absent from the snapshot" always means
 *     "deleted on the stream", so snapshot @ W == replay(1..W)).
 *
 * Pure: no I/O.
 */

import {
  REVIEW_ITEM_LAPSE_COUNT_MAX,
  REVIEW_ITEM_LAPSE_COUNT_MIN,
  REVIEW_ITEM_TEXT_MAX_LENGTH,
  REVIEW_ITEM_TOPIC_ID_MAX_LENGTH,
  isReviewItemIsoDate,
  isReviewItemStep,
  type ReviewItemLiveState,
  type ReviewItemState,
  type ReviewItemTombstone,
} from "@kpss/contracts";

/** The placeholder an EMPTY stored `ref_type` / `status` travels as (1–24 code points, lesson a). */
export const REVIEW_ITEM_TEXT_PLACEHOLDER = "bilinmiyor" as const;

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function codePoints(s: string): string[] {
  return Array.from(s);
}

/** A bounded 1–24 code-point owner string: empty -> placeholder, over-long -> its first 24 code points. */
function boundedText(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  const cps = codePoints(s);
  if (cps.length === 0) return REVIEW_ITEM_TEXT_PLACEHOLDER;
  return cps.length > REVIEW_ITEM_TEXT_MAX_LENGTH ? cps.slice(0, REVIEW_ITEM_TEXT_MAX_LENGTH).join("") : s;
}

function boundedKey(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value);
  return codePoints(s).length > REVIEW_ITEM_TOPIC_ID_MAX_LENGTH ? null : s;
}

function clampLapseCount(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return REVIEW_ITEM_LAPSE_COUNT_MIN;
  const i = Math.trunc(n);
  return Math.min(REVIEW_ITEM_LAPSE_COUNT_MAX, Math.max(REVIEW_ITEM_LAPSE_COUNT_MIN, i));
}

/** True iff the row can travel as a LIVE state (a ladder step and a `YYYY-MM-DD` next review date). */
export function isRepresentableReviewItemRow(row: Record<string, unknown>): boolean {
  return isReviewItemStep(Number(row.current_step)) && isReviewItemIsoDate(row.next_review_date);
}

/** The tombstone of a review item of `userId`. */
export function reviewItemTombstone(userId: string, reviewItemId: string): ReviewItemTombstone {
  return { userId: userId.toLowerCase(), reviewItemId: reviewItemId.toLowerCase(), deleted: true };
}

/**
 * Map one `sr_items` row (selected as documented above) to its wire state: the complete LIVE state, or — for an
 * unrepresentable row — its TOMBSTONE. Never throws for a row the owner table can hold.
 */
export function reviewItemStateFromRow(row: Record<string, unknown>): ReviewItemState {
  const userId = String(row.user_id).toLowerCase();
  const reviewItemId = String(row.id).toLowerCase();
  if (!isRepresentableReviewItemRow(row)) return reviewItemTombstone(userId, reviewItemId);
  const wrongAnswerId =
    row.wrong_answer_id === null || row.wrong_answer_id === undefined || !UUID_RE.test(String(row.wrong_answer_id))
      ? null
      : String(row.wrong_answer_id).toLowerCase();
  const live: ReviewItemLiveState = {
    userId,
    reviewItemId,
    deleted: false,
    refType: boundedText(row.ref_type),
    topicId: boundedKey(row.topic_id),
    wrongAnswerId,
    currentStep: Number(row.current_step) as ReviewItemLiveState["currentStep"],
    nextReviewDate: String(row.next_review_date),
    status: boundedText(row.status),
    lapseCount: clampLapseCount(row.lapse_count),
  };
  return live;
}

/** Exact equality of two wire states (the consumer-visible state). */
export function reviewItemStatesEqual(a: ReviewItemState, b: ReviewItemState): boolean {
  if (a.userId !== b.userId || a.reviewItemId !== b.reviewItemId || a.deleted !== b.deleted) return false;
  if (a.deleted || b.deleted) return true;
  return (
    a.refType === b.refType &&
    a.topicId === b.topicId &&
    a.wrongAnswerId === b.wrongAnswerId &&
    a.currentStep === b.currentStep &&
    a.nextReviewDate === b.nextReviewDate &&
    a.status === b.status &&
    a.lapseCount === b.lapseCount
  );
}

/** The review items a replacement changed: ids to emit a state for, and ids it removed. */
export interface ReviewItemNetDifference {
  /** Present after the replacement and new, or with a different wire state than before. Ascending. */
  readonly upsertedIds: string[];
  /** Present before the replacement only. Ascending. */
  readonly deletedIds: string[];
}

/**
 * The deterministic NET DIFFERENCE of one learner's review items before and after a replacement (importBackup):
 * before only -> deleted; after only -> upserted; in both with a different wire state -> upserted; in both with the
 * same wire state -> nothing. Each input must hold unique ids.
 */
export function computeReviewItemNetDifference(
  before: readonly ReviewItemState[],
  after: readonly ReviewItemState[],
): ReviewItemNetDifference {
  const index = (states: readonly ReviewItemState[], what: string): Map<string, ReviewItemState> => {
    const map = new Map<string, ReviewItemState>();
    for (const s of states) {
      const id = s.reviewItemId.toLowerCase();
      if (map.has(id)) throw new Error(`computeReviewItemNetDifference: duplicate id in \`${what}\``);
      map.set(id, s);
    }
    return map;
  };
  const beforeById = index(before, "before");
  const afterById = index(after, "after");
  const upsertedIds: string[] = [];
  const deletedIds: string[] = [];
  for (const [id, prev] of beforeById) {
    const next = afterById.get(id);
    if (!next) deletedIds.push(id);
    else if (!reviewItemStatesEqual(prev, next)) upsertedIds.push(id);
  }
  for (const id of afterById.keys()) {
    if (!beforeById.has(id)) upsertedIds.push(id);
  }
  return { upsertedIds: upsertedIds.sort(), deletedIds: deletedIds.sort() };
}
