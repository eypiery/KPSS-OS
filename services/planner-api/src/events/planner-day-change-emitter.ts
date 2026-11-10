/**
 * @fileoverview The ONE same-transaction emission step every Planner write path
 * calls after its row writes (W4-L, docs/architecture/W4L_PLANNER_SOURCE.md §3):
 * for the `n` DISTINCT program days the write changed it allocates `n` learner
 * planner stream sequences, materializes each day's complete state (read inside
 * the transaction, AFTER the allocation — see the lock-order note in
 * `planner-stream.ts`) and inserts one `planner.day.changed` v1 outbox row per
 * day, ascending by `date`.
 *
 * A write that changed nothing passes an empty set and emits nothing (no
 * sequence is consumed). Any failure throws, so the caller's transaction rolls
 * the write, the allocation and every outbox row back together.
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { isPlannerIsoDate, type PlannerDayChangedEvent } from "@kpss/contracts";
import type { PlannerEventContext } from "./event-write-context.js";
import { buildPlannerDayChangedV1 } from "./materialize-planner-day-changed.js";
import { insertPlannerOutboxEvent } from "./planner-outbox-writer.js";
import { plannerDayStateFromRows, readPlannerDayRowsByIds, readPlannerTaskRowsByDay } from "./planner-day-state.js";
import { allocatePlannerStreamSequences, lockPlannerStream } from "./planner-stream.js";

export interface EmitPlannerDayChangesInput {
  userId: string;
  /** The program days the write changed (duplicates / case variants collapse to one event per day). */
  programDayIds: Iterable<string>;
  context: PlannerEventContext;
  /** Captured ONCE per write; defaults to now. */
  occurredAt?: string;
}

/**
 * Emit one `planner.day.changed` v1 event per distinct changed program day, in the
 * caller's transaction. Returns the emitted events (ascending `date` = ascending
 * `aggregateVersion`); an empty input returns `[]` and touches nothing.
 */
export async function emitPlannerDayChanges(
  tx: postgres.TransactionSql,
  input: EmitPlannerDayChangesInput,
): Promise<PlannerDayChangedEvent[]> {
  const ids = [...new Set([...input.programDayIds].map((id) => String(id).toLowerCase()))];
  if (ids.length === 0) return [];

  const userId = input.userId.toLowerCase();
  const occurredAt = input.occurredAt ?? new Date().toISOString();
  // The learner's stream row lock is taken HERE, after every row write of the caller (see planner-stream.ts).
  await lockPlannerStream(tx, userId);

  const found = await readPlannerDayRowsByIds(tx, userId, ids);
  if (found.length !== ids.length) {
    throw new Error(
      `emitPlannerDayChanges: ${ids.length - found.length} changed program day(s) not found for the learner — refusing to emit`,
    );
  }
  // W4-L D8 — a legacy day whose date the contract cannot represent (a year outside 0001–9999) is left out of the
  // stream and the snapshot alike; it never blocks the write. Sequences are allocated only for representable days.
  const days = found.filter((d) => isPlannerIsoDate(d.date));
  if (days.length === 0) return [];
  days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const sequences = await allocatePlannerStreamSequences(tx, userId, days.length);
  const tasksByDay = await readPlannerTaskRowsByDay(tx, userId, days.map((d) => String(d.id).toLowerCase()));

  const events: PlannerDayChangedEvent[] = [];
  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    const state = plannerDayStateFromRows(day, tasksByDay.get(String(day.id).toLowerCase()) ?? []);
    const event = buildPlannerDayChangedV1(
      { userId, streamSequence: sequences.first + i, eventId: randomUUID(), occurredAt },
      state,
      input.context,
    );
    await insertPlannerOutboxEvent(tx, event);
    events.push(event);
  }
  return events;
}
