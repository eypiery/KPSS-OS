/**
 * @fileoverview The ONE same-transaction emission step every Exams write path calls after its row writes (W4-M,
 * docs/architecture/W4M_ASSESSMENT_SOURCE.md §3; mirrors the Planner `planner-day-change-emitter.ts`).
 *
 * It takes the learner's stream row lock (LAST — see the lock-order note in `exams-stream.ts`), reads the changed
 * exams inside the transaction, allocates exactly one sequence per emitted event (gapless) and inserts one
 * `assessment.exam.changed` v1 outbox row per changed exam:
 *   - a TOMBSTONE (always representable) per exam the write deleted AND per exam the write created / replaced that
 *     the contract cannot represent (W4-M legacy rule, `exam-state.ts`; §6 D2 of W4M_ASSESSMENT_SOURCE.md) — such an
 *     exam is absent from the snapshot, so the stream must say "deleted" too, or a consumer that held its earlier live
 *     state would keep it forever (snapshot at W == replay(1..W)); for a consumer that never held it, it is a no-op;
 *     all tombstones ascending by `examId`, first;
 *   - then the COMPLETE live state per representable exam the write created / replaced, in ascending (`date`,
 *     `createdAt`, `examId`).
 *
 * A write that changed nothing passes empty sets and emits nothing (no sequence is consumed, no lock taken). Any
 * failure throws, so the caller's transaction rolls the write, the allocation and every outbox row back together.
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import type { AssessmentExamChangedEvent, AssessmentExamLiveState, AssessmentExamState } from "@kpss/contracts";
import type { ExamsEventContext } from "./event-write-context.js";
import { buildExamChangedV1 } from "./materialize-exam-changed.js";
import { insertExamsOutboxEvent } from "./exams-outbox-writer.js";
import {
  examLiveStateFromRows,
  isRepresentableExamRow,
  readExamRowsByIds,
  readExamSubjectRowsByExam,
} from "./exam-state.js";
import { allocateExamsStreamSequences, lockExamsStream } from "./exams-stream.js";

export interface EmitExamChangesInput {
  userId: string;
  /**
   * Exams the write created or replaced — each MUST exist for the learner after the write. One the contract cannot
   * represent is emitted as a tombstone (§6 D2).
   */
  upsertedExamIds?: Iterable<string>;
  /** Exams the write deleted — none may exist for the learner after the write. An id also upserted is not deleted. */
  deletedExamIds?: Iterable<string>;
  context: ExamsEventContext;
  /** Captured ONCE per write; defaults to now. */
  occurredAt?: string;
}

/** Emission order of live states: ascending `date`, then `createdAt`, then `examId` (fixed-width text forms). */
function compareChronological(a: AssessmentExamLiveState, b: AssessmentExamLiveState): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.examId < b.examId ? -1 : a.examId > b.examId ? 1 : 0;
}

function distinctLower(ids: Iterable<string> | undefined): string[] {
  return [...new Set([...(ids ?? [])].map((id) => String(id).toLowerCase()))];
}

/**
 * Emit one `assessment.exam.changed` v1 event per distinct changed exam, in the caller's transaction. Returns the
 * emitted events in stream order; an empty input returns `[]` and touches nothing.
 */
export async function emitExamChanges(
  tx: postgres.TransactionSql,
  input: EmitExamChangesInput,
): Promise<AssessmentExamChangedEvent[]> {
  const upserted = distinctLower(input.upsertedExamIds);
  const upsertedSet = new Set(upserted);
  const deleted = distinctLower(input.deletedExamIds).filter((id) => !upsertedSet.has(id));
  if (upserted.length === 0 && deleted.length === 0) return [];

  const userId = input.userId.toLowerCase();
  const occurredAt = input.occurredAt ?? new Date().toISOString();
  // The learner's stream row lock is taken HERE, after every row write of the caller (see exams-stream.ts).
  await lockExamsStream(tx, userId);

  const found = await readExamRowsByIds(tx, userId, upserted);
  if (found.length !== upserted.length) {
    throw new Error(
      `emitExamChanges: ${upserted.length - found.length} changed exam(s) not found for the learner — refusing to emit`,
    );
  }
  if (deleted.length > 0) {
    const stillThere = await readExamRowsByIds(tx, userId, deleted);
    if (stillThere.length > 0) {
      throw new Error(`emitExamChanges: ${stillThere.length} deleted exam(s) still exist for the learner — refusing to emit`);
    }
  }

  // W4-M legacy rule (§6 D2) — an exam the contract cannot represent is off the wire: it is emitted as a tombstone,
  // never as a live state; sequences are allocated for exactly the emitted events.
  const liveRows = found.filter(isRepresentableExamRow);
  const unrepresentable = found.filter((r) => !isRepresentableExamRow(r)).map((r) => String(r.id).toLowerCase());
  const subjectsByExam = await readExamSubjectRowsByExam(
    tx,
    userId,
    liveRows.map((r) => String(r.id).toLowerCase()),
  );
  const liveStates: AssessmentExamLiveState[] = liveRows
    .map((r) => examLiveStateFromRows(r, subjectsByExam.get(String(r.id).toLowerCase()) ?? []))
    .sort(compareChronological);
  const tombstones: AssessmentExamState[] = [...deleted, ...unrepresentable]
    .sort()
    .map((examId) => ({ userId, examId, deleted: true }));

  const states: AssessmentExamState[] = [...tombstones, ...liveStates];
  if (states.length === 0) return [];
  const sequences = await allocateExamsStreamSequences(tx, userId, states.length);

  const events: AssessmentExamChangedEvent[] = [];
  for (let i = 0; i < states.length; i++) {
    const event = buildExamChangedV1(
      { userId, streamSequence: sequences.first + i, eventId: randomUUID(), occurredAt },
      states[i],
      input.context,
    );
    await insertExamsOutboxEvent(tx, event);
    events.push(event);
  }
  return events;
}
