/**
 * @fileoverview W4-M — the in-transaction OrderedProjector for `assessment.exam.changed` v1
 * (docs/architecture/W4M_ASSESSMENT_SOURCE.md §4).
 *
 * The event schema is NOT redefined here: the envelope is validated with the canonical strict
 * `validateAssessmentExamChangedEvent` from `@kpss/contracts` (closed live state / tombstone / subject result, ordered and
 * unique subject results, exact two-decimal `net`). Each event carries the COMPLETE state of one exam — or its tombstone — so
 * its effect is a REPLACEMENT of that exam: a live state upserts the exam row and replaces the exam's subject-result rows by
 * exactly the event's results; a tombstone deletes the exam row and its results. All through the engine's own L4 transaction.
 * There is NO watermark column and NO checkpoint here: ordering, gap buffering and idempotence belong to `applyOrderedEvent`
 * and `projection_checkpoints`.
 *
 * Mapping choices the contract does not fix: `exam_date` is the exam date as a SQL date, `exam_created_at` the owner's
 * `createdAt` as a timestamptz (microsecond precision, exactly the wire's), `net` a NUMERIC(5,2) written from the number's
 * decimal text (never float arithmetic). A tombstone for an exam this store does not hold is a no-op (the snapshot may not
 * have listed it, or an earlier event never created it). An exam whose date or createdAt has year 0000 is contract-valid text
 * but has no PostgreSQL value; no owner can emit one (the owner's own columns cannot hold it), so it is poison, never a retry.
 */

import { validateAssessmentExamChangedEvent, type AssessmentExamLiveState } from "@kpss/contracts";
import { PoisonEventError } from "./errors.js";
import type { L4Transaction, OrderedProjector, OrderedStreamEvent, ProjectionIdentity } from "./model.js";

/** Case-insensitive UUID equality (a buffered event's id is rebuilt lowercase from a PG uuid). */
function sameUuid(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** True iff the exam's date and createdAt have a PostgreSQL value (year 0000 is valid wire text but not a SQL date). */
export function isStorableAssessmentExam(exam: AssessmentExamLiveState): boolean {
  return !exam.date.startsWith("0000-") && !exam.createdAt.startsWith("0000-");
}

/**
 * Writes ONE live exam's complete state for `userId` at `projectionVersion` through `tx`: upserts the exam row, removes the
 * exam's subject results, then inserts the given results. Shared by the projector and the snapshot attachment so both write
 * identical rows.
 */
export async function replaceAssessmentExam(tx: L4Transaction, projectionVersion: number, userId: string, exam: AssessmentExamLiveState): Promise<void> {
  const examId = exam.examId.toLowerCase();
  await tx`
    INSERT INTO learner_home_exams (
      projection_version, user_id, exam_id, exam_date, exam_created_at, exam_type, total_questions
    ) VALUES (
      ${projectionVersion}, ${userId}::uuid, ${examId}::uuid, ${exam.date}::date, ${exam.createdAt}::timestamptz, ${exam.type}, ${exam.totalQuestions}
    )
    ON CONFLICT (projection_version, user_id, exam_id) DO UPDATE SET
      exam_date = EXCLUDED.exam_date,
      exam_created_at = EXCLUDED.exam_created_at,
      exam_type = EXCLUDED.exam_type,
      total_questions = EXCLUDED.total_questions,
      updated_at = now()
  `;
  await tx`
    DELETE FROM learner_home_exam_subject_results
    WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid AND exam_id = ${examId}::uuid
  `;
  for (const result of exam.subjectResults) {
    await tx`
      INSERT INTO learner_home_exam_subject_results (
        projection_version, user_id, exam_id, subject_id, correct, wrong, blank, net
      ) VALUES (
        ${projectionVersion}, ${userId}::uuid, ${examId}::uuid, ${result.subjectId}, ${result.correct}, ${result.wrong}, ${result.blank},
        ${String(result.net)}::numeric
      )
    `;
  }
}

/** Removes ONE exam (and its subject results) of `userId` at `projectionVersion` — the effect of a tombstone. */
export async function deleteAssessmentExam(tx: L4Transaction, projectionVersion: number, userId: string, examId: string): Promise<void> {
  const id = examId.toLowerCase();
  await tx`
    DELETE FROM learner_home_exam_subject_results
    WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid AND exam_id = ${id}::uuid
  `;
  await tx`
    DELETE FROM learner_home_exams
    WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid AND exam_id = ${id}::uuid
  `;
}

export function createAssessmentExamProjector(projection: Pick<ProjectionIdentity, "version">): OrderedProjector {
  const projectionVersion = projection.version;

  return {
    async applyEvent(tx: L4Transaction, event: OrderedStreamEvent): Promise<void> {
      const envelope = event.envelope;
      if (!validateAssessmentExamChangedEvent(envelope)) {
        throw new PoisonEventError("ASSESSMENT_EXAM_INVALID_ENVELOPE", "not a valid assessment.exam.changed v1 event");
      }
      const { payload } = envelope;
      if (
        event.userId === null ||
        !sameUuid(payload.userId, event.userId) ||
        !sameUuid(envelope.aggregateId, event.userId) ||
        !sameUuid(envelope.eventId, event.eventId) ||
        envelope.aggregateVersion !== event.sequence
      ) {
        throw new PoisonEventError("ASSESSMENT_EXAM_EVENT_MISMATCH", "envelope does not match the ordered stream event");
      }
      const userId = payload.userId.toLowerCase();
      if (payload.deleted) {
        await deleteAssessmentExam(tx, projectionVersion, userId, payload.examId);
        return;
      }
      if (!isStorableAssessmentExam(payload)) {
        throw new PoisonEventError("ASSESSMENT_EXAM_UNSTORABLE_DATE", "an exam date or creation time has no storable value");
      }
      await replaceAssessmentExam(tx, projectionVersion, userId, payload);
    },
  };
}
