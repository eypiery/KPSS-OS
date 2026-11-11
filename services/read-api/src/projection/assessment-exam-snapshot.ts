/**
 * @fileoverview W4-M — replace-at-watermark snapshot attachment for the LearnerHome exam rows.
 *
 * Builds on the engine's generic `attachSnapshotAtWatermark`: in ONE L4 transaction the learner's existing
 * `learner_home_exams` / `learner_home_exam_subject_results` rows for the projection version are replaced by the snapshot's
 * live exams (each with all of its subject results), and `projection_checkpoints` is advanced to the snapshot watermark W by
 * the engine itself. Events with `stream_sequence <= W` are afterwards skipped as duplicates by `applyOrderedEvent`; events
 * `> W` are projected (and any buffered tail drained). The rows are written by the projector's own `replaceAssessmentExam`,
 * so a snapshot exam and an event carrying the same state produce identical rows. A snapshot carries live exams only: an
 * exam deleted before W is simply absent, so replacing the learner's whole state removes it.
 */

import { isAssessmentExamLiveState, type AssessmentExamLiveState } from "@kpss/contracts";
import type postgres from "postgres";
import { attachSnapshotAtWatermark, type AttachOutcome } from "./apply-engine.js";
import { createAssessmentExamProjector, isStorableAssessmentExam, replaceAssessmentExam } from "./assessment-exam-projector.js";
import { InvalidProjectionInputError } from "./errors.js";
import { isUuid, type ApplyHooks, type BootstrapMode, type L4Transaction, type ProjectionIdentity, type RetryPolicy } from "./model.js";

export interface AttachAssessmentExamSnapshotOptions {
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  /** The ordered stream the checkpoint is keyed by; defaults to the user id (the learner stream). */
  readonly sourceStream?: string;
  readonly userId: string;
  readonly bootstrapMode: BootstrapMode;
  /** The source watermark W the whole `exams` batch is consistent with (integer >= 0). */
  readonly watermark: number;
  /** The COMPLETE set of the learner's live exams (empty = the learner has no exams). */
  readonly exams: readonly AssessmentExamLiveState[];
  readonly retry: RetryPolicy;
  readonly asOf?: string | null;
  readonly hooks?: ApplyHooks;
}

function assertSnapshotExams(userId: string, exams: readonly AssessmentExamLiveState[]): void {
  if (!Array.isArray(exams)) throw new InvalidProjectionInputError("snapshot exams must be an array");
  const examIds = new Set<string>();
  for (const exam of exams) {
    if (!isAssessmentExamLiveState(exam)) throw new InvalidProjectionInputError("snapshot exam is not a valid live exam");
    if (exam.userId.toLowerCase() !== userId) throw new InvalidProjectionInputError("snapshot exam belongs to another learner");
    if (!isStorableAssessmentExam(exam)) throw new InvalidProjectionInputError("snapshot exam has no storable date");
    const examId = exam.examId.toLowerCase();
    if (examIds.has(examId)) throw new InvalidProjectionInputError("snapshot lists the same exam twice");
    examIds.add(examId);
  }
}

async function replaceExamState(tx: L4Transaction, projectionVersion: number, userId: string, exams: readonly AssessmentExamLiveState[]): Promise<void> {
  await tx`DELETE FROM learner_home_exam_subject_results WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid`;
  await tx`DELETE FROM learner_home_exams WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid`;
  for (const exam of exams) await replaceAssessmentExam(tx, projectionVersion, userId, exam);
}

export async function attachAssessmentExamSnapshot(sql: postgres.Sql, o: AttachAssessmentExamSnapshotOptions): Promise<AttachOutcome> {
  if (!isUuid(o.userId)) throw new InvalidProjectionInputError("userId must be a UUID");
  const userId = o.userId.toLowerCase();
  assertSnapshotExams(userId, o.exams);

  return attachSnapshotAtWatermark(sql, {
    projection: o.projection,
    sourceName: o.sourceName,
    sourceStream: o.sourceStream ?? userId,
    userId,
    bootstrapMode: o.bootstrapMode,
    watermark: o.watermark,
    applySnapshot: (tx) => replaceExamState(tx, o.projection.version, userId, o.exams),
    projector: createAssessmentExamProjector(o.projection),
    retry: o.retry,
    asOf: o.asOf,
    hooks: o.hooks,
  });
}
