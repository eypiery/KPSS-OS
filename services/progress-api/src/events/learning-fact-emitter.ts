/**
 * @fileoverview The ONE same-transaction emission step of the five Progress LEARNING facts (W7-P;
 * WAVE7_EXECUTION_BRIEF T4, T19, T22, C4, C10, C31, C32).
 *
 * Every writer of the five learner tables (`user_topic_progress`, `wrong_answers`, `sr_items`, `sr_reviews`,
 * `study_sessions`) calls it after its row writes, inside its own transaction, with the learner's `learning_fact_stream`
 * row already locked (upsert-then-lock, `learning-fact-stream.ts`). It
 *   1. reads the changed rows back IN the transaction through the ONE T22 projection of W7-B
 *      (`domain/learning-legacy-values.ts`, imported read-only): date / timestamp tokens computed in SQL, raw codes and
 *      SMALLINTs, free text and `mastery_components::text` as digests, `photo_path` as `hasPhoto`. A fact's state
 *      therefore equals B's baseline row for the same legacy row in canonical mirror form, by construction;
 *   2. allocates exactly one learning-fact sequence per fact (gapless; nothing changed → nothing allocated);
 *   3. materializes each fact (strictly validated) and inserts it into `domain_outbox` in the SAME transaction.
 * Any failure throws, so the caller's transaction rolls the write, the allocation and every outbox row back together.
 *
 * Exactly one fact per changed row. Removed sets come from the removing statement (`DELETE … RETURNING`), never from an
 * earlier SELECT. Facts of OTHER learners (cascades through legacy cross-learner links) go to THAT learner's stream,
 * whose row the caller locked up front in ascending order (T4).
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import {
  SR_ITEM_STATE_CHANGED_EVENT_TYPE,
  SR_REVIEW_RECORDED_EVENT_TYPE,
  STUDY_SESSION_STATE_CHANGED_EVENT_TYPE,
  TOPIC_PROGRESS_CHANGED_EVENT_TYPE,
  WRONG_ANSWER_CHANGED_EVENT_TYPE,
  type SrItemStateChangedEvent,
  type SrItemStateChangedPayload,
  type SrReviewRecordedEvent,
  type SrReviewRecordedPayload,
  type StudySessionStateChangedEvent,
  type StudySessionStateChangedPayload,
  type TopicProgressChangedCause,
  type TopicProgressChangedEvent,
  type TopicProgressChangedPayload,
  type WrongAnswerChangedEvent,
  type WrongAnswerChangedPayload,
} from "@kpss/contracts";
import {
  legacySrItemSelectSql,
  legacySrReviewSelectSql,
  legacyStudySessionSelectSql,
  legacyTopicProgressSelectSql,
  legacyWrongAnswerSelectSql,
  srItemFactState,
  srReviewFactReview,
  studySessionFactState,
  toBaselineSrItem,
  toBaselineSrReview,
  toBaselineStudySession,
  toBaselineTopicProgress,
  toBaselineWrongAnswer,
  topicProgressFactState,
  wrongAnswerFactState,
  type LearningBaselineTopicProgress,
  type LegacyProjectedRow,
} from "../domain/learning-legacy-values.js";
import type { StudySessionEventContext } from "./event-write-context.js";
import { allocateLearningFactStreamSequences } from "./learning-fact-stream.js";
import { materializeSrItemStateChangedV1 } from "./materialize-sr-item-state-changed.js";
import { materializeSrReviewRecordedV1 } from "./materialize-sr-review-recorded.js";
import { materializeStudySessionStateChangedV1 } from "./materialize-study-session-state-changed.js";
import { materializeTopicProgressChangedV1 } from "./materialize-topic-progress-changed.js";
import { materializeWrongAnswerChangedV1 } from "./materialize-wrong-answer-changed.js";
import { insertProgressOutboxEvent } from "./progress-outbox-writer.js";

// ---------------------------------------------------------------------------------------------------------------------
// Drafts (a payload waiting for its stream position)
// ---------------------------------------------------------------------------------------------------------------------

export type LearningFactDraft =
  | { readonly type: typeof TOPIC_PROGRESS_CHANGED_EVENT_TYPE; readonly payload: TopicProgressChangedPayload }
  | { readonly type: typeof WRONG_ANSWER_CHANGED_EVENT_TYPE; readonly payload: WrongAnswerChangedPayload }
  | { readonly type: typeof SR_REVIEW_RECORDED_EVENT_TYPE; readonly payload: SrReviewRecordedPayload }
  | { readonly type: typeof STUDY_SESSION_STATE_CHANGED_EVENT_TYPE; readonly payload: StudySessionStateChangedPayload }
  | { readonly type: typeof SR_ITEM_STATE_CHANGED_EVENT_TYPE; readonly payload: SrItemStateChangedPayload };

export type LearningFactEvent =
  | TopicProgressChangedEvent
  | WrongAnswerChangedEvent
  | SrReviewRecordedEvent
  | StudySessionStateChangedEvent
  | SrItemStateChangedEvent;

/** The five learner tables, as keys of a draft (the row identity a fact replaces). */
export type LearningFactTable = "user_topic_progress" | "study_sessions" | "wrong_answers" | "sr_items" | "sr_reviews";

/** A draft with the identity of the row it describes (`topicKey` for topic progress, the row id otherwise). */
export interface KeyedLearningFactDraft {
  readonly table: LearningFactTable;
  readonly key: string;
  readonly draft: LearningFactDraft;
}

function lower(id: unknown): string {
  return String(id).toLowerCase();
}

// ---------------------------------------------------------------------------------------------------------------------
// Tombstones (no row read: the row is gone)
// ---------------------------------------------------------------------------------------------------------------------

export function topicProgressTombstone(userId: string, topicKey: string, cause: TopicProgressChangedCause): KeyedLearningFactDraft {
  return {
    table: "user_topic_progress",
    key: topicKey,
    draft: { type: TOPIC_PROGRESS_CHANGED_EVENT_TYPE, payload: { userId: lower(userId), topicKey, deleted: true, cause, state: null } },
  };
}

export function studySessionTombstone(userId: string, studySessionId: string): KeyedLearningFactDraft {
  const id = lower(studySessionId);
  return {
    table: "study_sessions",
    key: id,
    draft: { type: STUDY_SESSION_STATE_CHANGED_EVENT_TYPE, payload: { userId: lower(userId), studySessionId: id, deleted: true, state: null } },
  };
}

export function wrongAnswerTombstone(userId: string, wrongAnswerId: string): KeyedLearningFactDraft {
  const id = lower(wrongAnswerId);
  return {
    table: "wrong_answers",
    key: id,
    draft: { type: WRONG_ANSWER_CHANGED_EVENT_TYPE, payload: { userId: lower(userId), wrongAnswerId: id, deleted: true, state: null } },
  };
}

export function srItemTombstone(userId: string, reviewItemId: string): KeyedLearningFactDraft {
  const id = lower(reviewItemId);
  return {
    table: "sr_items",
    key: id,
    draft: { type: SR_ITEM_STATE_CHANGED_EVENT_TYPE, payload: { userId: lower(userId), reviewItemId: id, deleted: true, state: null } },
  };
}

export function srReviewRemoved(userId: string, srReviewId: string, reviewItemId: string): KeyedLearningFactDraft {
  const id = lower(srReviewId);
  return {
    table: "sr_reviews",
    key: id,
    draft: {
      type: SR_REVIEW_RECORDED_EVENT_TYPE,
      payload: { userId: lower(userId), srReviewId: id, reviewItemId: lower(reviewItemId), change: "removed", review: null },
    },
  };
}

/** A removed `sr_reviews` row as returned by its removing statement (`RETURNING id, user_id, sr_item_id`). */
export interface RemovedSrReviewRow {
  id: unknown;
  user_id: unknown;
  sr_item_id: unknown;
}

/** A removed row of the other tables (`RETURNING id, user_id`). */
export interface RemovedLearningRow {
  id: unknown;
  user_id: unknown;
}

/** Group keyed drafts by the learner whose stream they belong to: owners ascending. */
export function groupDraftsByOwner(drafts: readonly KeyedLearningFactDraft[]): Map<string, KeyedLearningFactDraft[]> {
  const byOwner = new Map<string, KeyedLearningFactDraft[]>();
  for (const d of drafts) {
    const owner = d.draft.payload.userId;
    const list = byOwner.get(owner) ?? [];
    list.push(d);
    byOwner.set(owner, list);
  }
  return new Map([...byOwner.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

// ---------------------------------------------------------------------------------------------------------------------
// Live states (read back in the transaction through the ONE T22 projection)
// ---------------------------------------------------------------------------------------------------------------------

/** Engine-neutral uuid-array parameter (`$1` = comma-joined ids), as the baseline source uses. */
const IDS = `string_to_array($1::text, ',')::uuid[]`;

async function readProjected(tx: postgres.TransactionSql, text: string, param: string): Promise<LegacyProjectedRow[]> {
  return (await tx.unsafe(text, [param])) as unknown as LegacyProjectedRow[];
}

function distinctIds(ids: Iterable<string>): string[] {
  return [...new Set([...ids].map(lower))].sort();
}

/** Read live rows by id; every requested id MUST exist (a writer only asks for rows it just wrote). */
async function readByIds(tx: postgres.TransactionSql, table: Exclude<LearningFactTable, "user_topic_progress">, select: string, ids: Iterable<string>): Promise<LegacyProjectedRow[]> {
  const wanted = distinctIds(ids);
  if (wanted.length === 0) return [];
  const rows = await readProjected(tx, `SELECT ${select} FROM ${table} WHERE id = ANY(${IDS}) ORDER BY id`, wanted.join(","));
  if (rows.length !== wanted.length) {
    throw new Error(`learning facts: ${wanted.length - rows.length} changed ${table} row(s) not found — refusing to emit`);
  }
  return rows;
}

/** Every live row of one learner in one table (an import's post-image). */
async function readOfUser(tx: postgres.TransactionSql, table: LearningFactTable, select: string, userId: string): Promise<LegacyProjectedRow[]> {
  const order = table === "user_topic_progress" ? "topic_id" : "id";
  return (await tx.unsafe(`SELECT ${select} FROM ${table} WHERE user_id = $1::uuid ORDER BY ${order}`, [lower(userId)])) as unknown as LegacyProjectedRow[];
}

export type LearningRowSelector = { readonly ids: Iterable<string> } | { readonly userId: string };

async function rowsOf(tx: postgres.TransactionSql, table: Exclude<LearningFactTable, "user_topic_progress">, select: string, by: LearningRowSelector): Promise<LegacyProjectedRow[]> {
  return "ids" in by ? readByIds(tx, table, select, by.ids) : readOfUser(tx, table, select, by.userId);
}

export async function studySessionStateFacts(tx: postgres.TransactionSql, by: LearningRowSelector): Promise<KeyedLearningFactDraft[]> {
  return (await rowsOf(tx, "study_sessions", legacyStudySessionSelectSql(), by)).map((r) => {
    const b = toBaselineStudySession(r);
    return {
      table: "study_sessions",
      key: b.studySessionId,
      draft: {
        type: STUDY_SESSION_STATE_CHANGED_EVENT_TYPE,
        payload: { userId: lower(r.user_id), studySessionId: b.studySessionId, deleted: false, state: studySessionFactState(b) },
      },
    };
  });
}

export async function wrongAnswerStateFacts(tx: postgres.TransactionSql, by: LearningRowSelector): Promise<KeyedLearningFactDraft[]> {
  return (await rowsOf(tx, "wrong_answers", legacyWrongAnswerSelectSql(), by)).map((r) => {
    const b = toBaselineWrongAnswer(r);
    return {
      table: "wrong_answers",
      key: b.wrongAnswerId,
      draft: {
        type: WRONG_ANSWER_CHANGED_EVENT_TYPE,
        payload: { userId: lower(r.user_id), wrongAnswerId: b.wrongAnswerId, deleted: false, state: wrongAnswerFactState(b) },
      },
    };
  });
}

export async function srItemStateFacts(tx: postgres.TransactionSql, by: LearningRowSelector): Promise<KeyedLearningFactDraft[]> {
  return (await rowsOf(tx, "sr_items", legacySrItemSelectSql(), by)).map((r) => {
    const b = toBaselineSrItem(r);
    return {
      table: "sr_items",
      key: b.reviewItemId,
      draft: {
        type: SR_ITEM_STATE_CHANGED_EVENT_TYPE,
        payload: { userId: lower(r.user_id), reviewItemId: b.reviewItemId, deleted: false, state: srItemFactState(b) },
      },
    };
  });
}

export async function srReviewRecordedFacts(tx: postgres.TransactionSql, by: LearningRowSelector): Promise<KeyedLearningFactDraft[]> {
  return (await rowsOf(tx, "sr_reviews", legacySrReviewSelectSql(), by)).map((r) => {
    const b = toBaselineSrReview(r);
    return {
      table: "sr_reviews",
      key: b.srReviewId,
      draft: {
        type: SR_REVIEW_RECORDED_EVENT_TYPE,
        payload: { userId: lower(r.user_id), srReviewId: b.srReviewId, reviewItemId: b.reviewItemId, change: "recorded", review: srReviewFactReview(b) },
      },
    };
  });
}

/** The learner's `user_topic_progress` rows in baseline form (all of them, or the listed topic keys). */
export async function readTopicProgressRows(
  tx: postgres.TransactionSql,
  userId: string,
  topicKeys?: readonly string[],
): Promise<LearningBaselineTopicProgress[]> {
  if (topicKeys === undefined) {
    return (await readOfUser(tx, "user_topic_progress", legacyTopicProgressSelectSql(), userId)).map(toBaselineTopicProgress);
  }
  if (topicKeys.length === 0) return [];
  // topic keys are raw legacy VARCHAR(128) values (any character): passed as one JSON array, never split on a separator.
  // The JSON text is bound as `text` and cast to jsonb in SQL: bound directly as a jsonb parameter, postgres.js takes the
  // server-described jsonb type and JSON.stringify-s the already-JSON string again (a jsonb string scalar →
  // "cannot extract elements from a scalar" on real PostgreSQL; the embedded PGlite adapter passes it through).
  const rows = (await tx.unsafe(
    `SELECT ${legacyTopicProgressSelectSql()} FROM user_topic_progress
     WHERE user_id = $1::uuid AND topic_id IN (SELECT jsonb_array_elements_text($2::text::jsonb))
     ORDER BY topic_id`,
    [lower(userId), JSON.stringify([...new Set(topicKeys)])],
  )) as unknown as LegacyProjectedRow[];
  return rows.map(toBaselineTopicProgress);
}

/** A `topic.progress.changed` live-state draft from a baseline-form row. */
export function topicProgressStateFact(userId: string, row: LearningBaselineTopicProgress, cause: TopicProgressChangedCause): KeyedLearningFactDraft {
  return {
    table: "user_topic_progress",
    key: row.topicKey,
    draft: {
      type: TOPIC_PROGRESS_CHANGED_EVENT_TYPE,
      payload: { userId: lower(userId), topicKey: row.topicKey, deleted: false, cause, state: topicProgressFactState(row) },
    },
  };
}

/** The live `topic.progress.changed` drafts of the listed topics (each MUST exist after the write). */
export async function topicProgressStateFacts(
  tx: postgres.TransactionSql,
  userId: string,
  topicKeys: readonly string[],
  cause: TopicProgressChangedCause,
): Promise<KeyedLearningFactDraft[]> {
  const rows = await readTopicProgressRows(tx, userId, topicKeys);
  if (rows.length !== new Set(topicKeys).size) {
    throw new Error("learning facts: a changed user_topic_progress row was not found — refusing to emit");
  }
  return rows.map((r) => topicProgressStateFact(userId, r, cause));
}

// ---------------------------------------------------------------------------------------------------------------------
// Ordering of a replacement (import) or a cascade
// ---------------------------------------------------------------------------------------------------------------------

/** Dependents first: a removal never precedes the removal of a row that references it. */
const REMOVAL_ORDER: readonly LearningFactTable[] = ["sr_reviews", "sr_items", "wrong_answers", "study_sessions", "user_topic_progress"];
/** Referenced rows first. */
const STATE_ORDER: readonly LearningFactTable[] = ["user_topic_progress", "study_sessions", "wrong_answers", "sr_items", "sr_reviews"];

function byTableThenKey(order: readonly LearningFactTable[]) {
  return (a: KeyedLearningFactDraft, b: KeyedLearningFactDraft): number => {
    const t = order.indexOf(a.table) - order.indexOf(b.table);
    if (t !== 0) return t;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  };
}

/**
 * The stream order of ONE learner's facts for a write that removes and (re-)writes rows: first every removal whose row
 * is not written again (dependents first), then every written row's state (referenced rows first), each immediately
 * preceded by the removal of the same row when the write removed it first (an import with preserved ids): per row,
 * the tombstone / `removed` fact and then the full state, at consecutive positions.
 */
export function orderReplacementFacts(
  removals: readonly KeyedLearningFactDraft[],
  states: readonly KeyedLearningFactDraft[],
): LearningFactDraft[] {
  const id = (d: KeyedLearningFactDraft) => `${d.table}\u0000${d.key}`;
  const written = new Set(states.map(id));
  const removalOf = new Map(removals.map((d) => [id(d), d]));
  const out: LearningFactDraft[] = [];
  for (const r of [...removals].filter((d) => !written.has(id(d))).sort(byTableThenKey(REMOVAL_ORDER))) out.push(r.draft);
  for (const s of [...states].sort(byTableThenKey(STATE_ORDER))) {
    const r = removalOf.get(id(s));
    if (r) out.push(r.draft);
    out.push(s.draft);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Emission
// ---------------------------------------------------------------------------------------------------------------------

function materialize(draft: LearningFactDraft, streamSequence: number, occurredAt: string, context: StudySessionEventContext): LearningFactEvent {
  const base = { streamSequence, eventId: randomUUID(), occurredAt };
  switch (draft.type) {
    case TOPIC_PROGRESS_CHANGED_EVENT_TYPE:
      return materializeTopicProgressChangedV1({ ...base, payload: draft.payload }, context);
    case WRONG_ANSWER_CHANGED_EVENT_TYPE:
      return materializeWrongAnswerChangedV1({ ...base, payload: draft.payload }, context);
    case SR_REVIEW_RECORDED_EVENT_TYPE:
      return materializeSrReviewRecordedV1({ ...base, payload: draft.payload }, context);
    case STUDY_SESSION_STATE_CHANGED_EVENT_TYPE:
      return materializeStudySessionStateChangedV1({ ...base, payload: draft.payload }, context);
    case SR_ITEM_STATE_CHANGED_EVENT_TYPE:
      return materializeSrItemStateChangedV1({ ...base, payload: draft.payload }, context);
    default: {
      const never: never = draft;
      throw new Error(`learning facts: unknown draft ${JSON.stringify(never)}`);
    }
  }
}

/**
 * Emit ONE learner's facts, in the given order, on that learner's `learner_learning_facts` stream, in the caller's
 * transaction. The caller has locked the learner's `learning_fact_stream` row (upsert-then-lock) before any table row
 * lock. Every draft must belong to `userId`. An empty list touches nothing and consumes no sequence.
 */
export async function emitLearningFacts(
  tx: postgres.TransactionSql,
  userId: string,
  drafts: readonly LearningFactDraft[],
  context: StudySessionEventContext,
  occurredAt: string,
): Promise<LearningFactEvent[]> {
  if (drafts.length === 0) return [];
  const owner = lower(userId);
  for (const d of drafts) {
    if (d.payload.userId !== owner) {
      throw new Error("learning facts: a fact of another learner was handed to this learner's stream — refusing to emit");
    }
  }
  const sequences = await allocateLearningFactStreamSequences(tx, owner, drafts.length);
  const events: LearningFactEvent[] = [];
  for (let i = 0; i < drafts.length; i++) {
    const event = materialize(drafts[i], sequences.first + i, occurredAt, context);
    await insertProgressOutboxEvent(tx, event);
    events.push(event);
  }
  return events;
}

/**
 * Emit the removal facts of several learners (a cascade or an import reaching legacy cross-learner rows): each owner's
 * facts on that owner's stream, owners ascending, each list in removal order. Every owner's stream row was locked by
 * the caller up front (ascending, after all W4-N locks).
 */
export async function emitLearningRemovalsByOwner(
  tx: postgres.TransactionSql,
  removals: readonly KeyedLearningFactDraft[],
  context: StudySessionEventContext,
  occurredAt: string,
  skipOwner?: string,
): Promise<LearningFactEvent[]> {
  const events: LearningFactEvent[] = [];
  const skip = skipOwner === undefined ? undefined : lower(skipOwner);
  for (const [owner, list] of groupDraftsByOwner(removals)) {
    if (owner === skip) continue;
    events.push(...(await emitLearningFacts(tx, owner, orderReplacementFacts(list, []), context, occurredAt)));
  }
  return events;
}

/** Removal drafts of `sr_reviews` rows from their removing statement, each on its own owner's stream. */
export function srReviewRemovals(rows: readonly RemovedSrReviewRow[]): KeyedLearningFactDraft[] {
  return rows.map((r) => srReviewRemoved(lower(r.user_id), lower(r.id), lower(r.sr_item_id)));
}

/** Removal drafts of `sr_items` rows from their removing statement, each on its own owner's stream. */
export function srItemRemovals(rows: readonly RemovedLearningRow[]): KeyedLearningFactDraft[] {
  return rows.map((r) => srItemTombstone(lower(r.user_id), lower(r.id)));
}
