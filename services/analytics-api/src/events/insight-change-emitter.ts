/**
 * @fileoverview The ONE same-transaction emission step every Analytics insight write path calls after its row writes
 * (W4-N, docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2; mirrors the Exams `exam-change-emitter.ts`).
 *
 * The caller hands over:
 *  - `before` — the wire states of the insights the write could change, read INSIDE the transaction from rows the
 *    write had LOCKED before changing them (`SELECT … FOR UPDATE`), or returned by the very statement that removed them
 *    (`DELETE … RETURNING`) — never from an unlocked earlier read (lesson (i));
 *  - `changedInsightIds` — the insights the write's own statements reported as written (`… RETURNING id`); each MUST
 *    exist for the learner after the write;
 *  - `removedInsightIds` — the insights the write deleted and did not write again — exactly the rows its own
 *    `DELETE … RETURNING` reported (only a restore does this); none may exist for the learner after the write.
 *
 * It takes the learner's stream row lock (LAST — see the lock-order note in `insight-stream.ts`), reads the state of
 * every changed insight AFTER the write, and emits one `insight.changed` v1 event per insight whose WIRE state actually
 * changed (lesson (f): exactly one sequence per emitted event, gapless; nothing when nothing changed):
 *  - a written insight with no `before` state (newly inserted, or one the write could not lock beforehand) is emitted;
 *  - a written insight whose wire state equals its `before` state is NOT emitted (e.g. a mark-read of an insight
 *    already read, a reconcile upsert that re-derives identical content, a restore that writes an insight back
 *    unchanged);
 *  - a REMOVED insight is emitted as a TOMBSTONE (`deleted: true` + the identity; W4-N §6 — the W4-M exams pattern),
 *    whatever its last status: the snapshot no longer carries it, so the stream must say "removed" too
 *    (snapshot at W == replay(1..W)). The former interim rule (publish the last state as `arsiv`) is gone.
 * Tombstones go out first, ascending by `insightId`; then the live states, ascending `createdAt`, then `insightId`. A write that changed nothing passes empty sets and emits
 * nothing (no sequence is consumed, no lock taken). Any failure throws, so the caller's transaction rolls the write,
 * the allocation and every outbox row back together.
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import type { InsightChangedEvent, InsightLiveState, InsightState } from "@kpss/contracts";
import type { AnalyticsEventContext } from "./event-write-context.js";
import { buildInsightChangedV1 } from "./materialize-insight-changed.js";
import { insertAnalyticsOutboxEvent } from "./analytics-outbox-writer.js";
import { readInsightStatesByIds, sameInsightState } from "./insight-state.js";
import { allocateInsightStreamSequences, lockInsightStream } from "./insight-stream.js";

export interface EmitInsightChangesInput {
  userId: string;
  /** Live wire states before the write, keyed by insight id (any case), of rows the write locked or removed. */
  before?: ReadonlyMap<string, InsightLiveState>;
  /** Insights the write's statements reported as written — each MUST exist for the learner after the write. */
  changedInsightIds?: Iterable<string>;
  /** Insights the write deleted (`DELETE … RETURNING`) and did not write again — each MUST be gone after the write. */
  removedInsightIds?: Iterable<string>;
  context: AnalyticsEventContext;
  /** Captured ONCE per write; defaults to now. */
  occurredAt?: string;
}

function distinctLower(ids: Iterable<string> | undefined): string[] {
  return [...new Set([...(ids ?? [])].map((id) => String(id).toLowerCase()))];
}

function compareEmissionOrder(a: InsightLiveState, b: InsightLiveState): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.insightId < b.insightId ? -1 : a.insightId > b.insightId ? 1 : 0;
}

/** Collect a written / removed insight id set from `… RETURNING id` rows. */
export function idsOf(rows: readonly Readonly<Record<string, unknown>>[]): string[] {
  return rows.map((r) => String(r.id).toLowerCase());
}

/**
 * Emit one `insight.changed` v1 event per insight whose wire state changed, in the caller's transaction. Returns the
 * emitted events in stream order; an empty input returns `[]` and touches nothing.
 */
export async function emitInsightChanges(
  tx: postgres.TransactionSql,
  input: EmitInsightChangesInput,
): Promise<InsightChangedEvent[]> {
  const changed = distinctLower(input.changedInsightIds);
  const changedSet = new Set(changed);
  const removed = distinctLower(input.removedInsightIds).filter((id) => !changedSet.has(id));
  if (changed.length === 0 && removed.length === 0) return [];

  const before = new Map<string, InsightLiveState>();
  for (const [id, state] of input.before ?? []) before.set(String(id).toLowerCase(), state);

  const userId = input.userId.toLowerCase();
  const occurredAt = input.occurredAt ?? new Date().toISOString();
  // The learner's stream row lock is taken HERE, after every row lock and write of the caller (insight-stream.ts).
  await lockInsightStream(tx, userId);

  const after = await readInsightStatesByIds(tx, userId, changed);
  if (after.size !== changed.length) {
    throw new Error(
      `emitInsightChanges: ${changed.length - after.size} changed insight(s) not found for the learner — refusing to emit`,
    );
  }
  if (removed.length > 0) {
    const stillThere = await readInsightStatesByIds(tx, userId, removed);
    if (stillThere.size > 0) {
      throw new Error(`emitInsightChanges: ${stillThere.size} removed insight(s) still exist for the learner — refusing to emit`);
    }
  }

  const liveStates: InsightLiveState[] = [];
  for (const id of changed) {
    const now = after.get(id) as InsightLiveState;
    const was = before.get(id);
    if (was === undefined || !sameInsightState(was, now)) liveStates.push(now);
  }
  liveStates.sort(compareEmissionOrder);
  // W4-N §6 — one TOMBSTONE per removed insight (always representable; never its last state re-published).
  const tombstones: InsightState[] = [...removed].sort().map((insightId) => ({ userId, insightId, deleted: true }));
  const states: InsightState[] = [...tombstones, ...liveStates];
  if (states.length === 0) return [];

  const sequences = await allocateInsightStreamSequences(tx, userId, states.length);
  const events: InsightChangedEvent[] = [];
  for (let i = 0; i < states.length; i++) {
    const event = buildInsightChangedV1(
      { userId, streamSequence: sequences.first + i, eventId: randomUUID(), occurredAt },
      states[i],
      input.context,
    );
    await insertAnalyticsOutboxEvent(tx, event);
    events.push(event);
  }
  return events;
}
