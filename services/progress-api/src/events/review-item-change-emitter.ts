/**
 * @fileoverview The ONE same-transaction emission step every Progress review-item write path calls after its row
 * writes (W4-N, docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1; mirrors the Exams `exam-change-emitter.ts`, with
 * the Progress lock order: the learner's stream row is locked FIRST by the write path — see `review-item-stream.ts`).
 *
 * For ONE learner it reads the changed review items inside the transaction, allocates exactly one sequence per emitted
 * event (gapless) and inserts one `review.item.changed` v1 outbox row per changed item:
 *   - a TOMBSTONE per item the write removed AND per item the write created / changed that the contract cannot
 *     represent (`review-item-state.ts`; W4-M §6 D2) — all tombstones first, ascending by `reviewItemId`;
 *   - then the COMPLETE live state per representable created / changed item, ascending by (`nextReviewDate`,
 *     `reviewItemId`) — the snapshot order.
 *
 * A write that changed nothing passes empty sets and emits nothing (no sequence is consumed). Any failure throws, so
 * the caller's transaction rolls the write, the allocation and every outbox row back together.
 *
 * The removed-id sets MUST come from the statement that removed the rows (`DELETE ... RETURNING`), never from an
 * earlier SELECT (binding lessons h / i).
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import type { ReviewItemChangedEvent, ReviewItemLiveState, ReviewItemState } from "@kpss/contracts";
import type { StudySessionEventContext } from "./event-write-context.js";
import { materializeReviewItemChangedV1 } from "./materialize-review-item-changed.js";
import { insertProgressOutboxEvent } from "./progress-outbox-writer.js";
import { reviewItemStateFromRow, reviewItemTombstone } from "./review-item-state.js";
import { allocateReviewItemStreamSequences, lockReviewItemStream } from "./review-item-stream.js";

export interface EmitReviewItemChangesInput {
  /** The learner whose stream the events go to — the owner of every listed item. */
  userId: string;
  /** Items the write created or changed — each MUST exist for the learner after the write. */
  upsertedIds?: Iterable<string>;
  /** Items the write removed — none may exist for the learner after the write. An id also upserted is not removed. */
  deletedIds?: Iterable<string>;
  context: StudySessionEventContext;
  /** Captured ONCE per write. */
  occurredAt: string;
}

/** One removed row as returned by the removing statement's `RETURNING id, user_id`. */
export interface RemovedReviewItemRow {
  id: unknown;
  user_id: unknown;
}

function distinctLower(ids: Iterable<string> | undefined): string[] {
  return [...new Set([...(ids ?? [])].map((id) => String(id).toLowerCase()))];
}

function compareSnapshotOrder(a: ReviewItemLiveState, b: ReviewItemLiveState): number {
  if (a.nextReviewDate !== b.nextReviewDate) return a.nextReviewDate < b.nextReviewDate ? -1 : 1;
  return a.reviewItemId < b.reviewItemId ? -1 : a.reviewItemId > b.reviewItemId ? 1 : 0;
}

/** Read the learner's review items by id, selecting the shared state columns (see `review-item-state.ts`). */
export async function readReviewItemRowsByIds(
  tx: postgres.TransactionSql,
  userId: string,
  ids: readonly string[],
): Promise<Record<string, unknown>[]> {
  if (ids.length === 0) return [];
  const rows = await tx`
    SELECT id, user_id, ref_type, topic_id, wrong_answer_id, current_step,
           CASE WHEN next_review_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
                THEN to_char(next_review_date, 'YYYY-MM-DD') END AS next_review_date,
           status, lapse_count
    FROM sr_items
    WHERE user_id = ${userId}::uuid
      AND id IN (SELECT jsonb_array_elements_text(${tx.json([...ids])}::jsonb)::uuid)
  `;
  return rows as unknown as Record<string, unknown>[];
}

/**
 * Emit one `review.item.changed` v1 event per distinct changed review item of ONE learner, in the caller's
 * transaction. Returns the emitted events in stream order; an empty input returns `[]` and touches nothing.
 */
export async function emitReviewItemChanges(
  tx: postgres.TransactionSql,
  input: EmitReviewItemChangesInput,
): Promise<ReviewItemChangedEvent[]> {
  const upserted = distinctLower(input.upsertedIds);
  const upsertedSet = new Set(upserted);
  const deleted = distinctLower(input.deletedIds).filter((id) => !upsertedSet.has(id));
  if (upserted.length === 0 && deleted.length === 0) return [];

  const userId = input.userId.toLowerCase();
  // The write path took this lock FIRST (lock order); re-taking a held row lock is a no-op. For a FOREIGN owner of
  // cascaded items this is where that learner's stream is locked.
  await lockReviewItemStream(tx, userId);

  const found = await readReviewItemRowsByIds(tx, userId, upserted);
  if (found.length !== upserted.length) {
    throw new Error(
      `emitReviewItemChanges: ${upserted.length - found.length} changed review item(s) not found for the learner — refusing to emit`,
    );
  }
  if (deleted.length > 0) {
    const stillThere = await readReviewItemRowsByIds(tx, userId, deleted);
    if (stillThere.length > 0) {
      throw new Error(
        `emitReviewItemChanges: ${stillThere.length} removed review item(s) still exist for the learner — refusing to emit`,
      );
    }
  }

  const mapped = found.map((r) => reviewItemStateFromRow(r));
  const live = mapped.filter((s): s is ReviewItemLiveState => !s.deleted).sort(compareSnapshotOrder);
  const unrepresentable = mapped.filter((s) => s.deleted).map((s) => s.reviewItemId);
  const tombstones: ReviewItemState[] = [...deleted, ...unrepresentable]
    .sort()
    .map((id) => reviewItemTombstone(userId, id));

  const states: ReviewItemState[] = [...tombstones, ...live];
  const sequences = await allocateReviewItemStreamSequences(tx, userId, states.length);

  const events: ReviewItemChangedEvent[] = [];
  for (let i = 0; i < states.length; i++) {
    const event = materializeReviewItemChangedV1(
      {
        userId,
        state: states[i],
        streamSequence: sequences.first + i,
        eventId: randomUUID(),
        occurredAt: input.occurredAt,
      },
      input.context,
    );
    await insertProgressOutboxEvent(tx, event);
    events.push(event);
  }
  return events;
}

/** Group removed rows by owner: `Map<ownerUserId, itemIds>`, owners ascending. */
export function groupRemovedByOwner(rows: readonly RemovedReviewItemRow[]): Map<string, string[]> {
  const byOwner = new Map<string, string[]>();
  for (const row of rows) {
    const owner = String(row.user_id).toLowerCase();
    const list = byOwner.get(owner) ?? [];
    list.push(String(row.id).toLowerCase());
    byOwner.set(owner, list);
  }
  return new Map([...byOwner.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/**
 * Tombstones for review items of OTHER learners that a write of `callerId` removed (an `ON DELETE CASCADE` through a
 * wrong answer of the caller that a foreign item links to — a cross-learner link only legacy / out-of-band rows can
 * hold; no runtime path creates one since W4-N §6 D1). The CALLER has already locked every owner's stream row, in
 * ascending order, before it removed the rows (W4-N §6 D2, `lockReviewItemStreams`); the re-lock here is a no-op. Each
 * foreign learner's stream receives one tombstone per removed item.
 */
export async function emitForeignReviewItemTombstones(
  tx: postgres.TransactionSql,
  callerId: string,
  removed: readonly RemovedReviewItemRow[],
  context: StudySessionEventContext,
  occurredAt: string,
): Promise<ReviewItemChangedEvent[]> {
  const caller = callerId.toLowerCase();
  const events: ReviewItemChangedEvent[] = [];
  for (const [owner, ids] of groupRemovedByOwner(removed)) {
    if (owner === caller) continue;
    events.push(...(await emitReviewItemChanges(tx, { userId: owner, deletedIds: ids, context, occurredAt })));
  }
  return events;
}
