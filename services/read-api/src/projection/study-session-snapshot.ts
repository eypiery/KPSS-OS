/**
 * @fileoverview W4-I — replace-at-watermark snapshot attachment for LearnerHome study sessions.
 *
 * Builds on the engine's `attachSnapshotAtWatermark`: in ONE L4 transaction the user's existing
 * `learner_home_study_sessions` rows for the projection version are replaced by the snapshot batch,
 * and `projection_checkpoints` is advanced to the snapshot watermark W by the engine itself. There
 * is NO watermark table or column here. Events with `stream_sequence <= W` are afterwards skipped
 * as duplicates by `applyOrderedEvent`; events `> W` are projected (and any buffered tail drained).
 *
 * Items use the contract's `StudySessionSnapshotItem` and the same mapping as the projector:
 * `duration_seconds = durationMin * 60`, `completed_at` = the study date at 00:00 UTC.
 */

import { isStudySessionSnapshotItem, type StudySessionSnapshotItem } from "@kpss/contracts";
import { attachSnapshotAtWatermark, type AttachOutcome } from "./apply-engine.js";
import { InvalidProjectionInputError } from "./errors.js";
import { createStudySessionProjector } from "./study-session-projector.js";
import { isUuid, type ApplyHooks, type BootstrapMode, type L4Transaction, type ProjectionIdentity, type RetryPolicy } from "./model.js";
import type postgres from "postgres";

export interface AttachStudySessionSnapshotOptions {
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  /** The ordered stream the checkpoint is keyed by; defaults to the user id (the learner stream). */
  readonly sourceStream?: string;
  readonly userId: string;
  readonly bootstrapMode: BootstrapMode;
  /** The source watermark W the whole `items` batch is consistent with (integer >= 0). */
  readonly watermark: number;
  /** The COMPLETE snapshot of the learner's sessions (empty = the learner has none). */
  readonly items: readonly StudySessionSnapshotItem[];
  readonly retry: RetryPolicy;
  readonly asOf?: string | null;
  readonly hooks?: ApplyHooks;
}

function assertSnapshotItems(items: readonly StudySessionSnapshotItem[]): void {
  if (!Array.isArray(items)) throw new InvalidProjectionInputError("snapshot items must be an array");
  for (const item of items) {
    if (!isStudySessionSnapshotItem(item)) throw new InvalidProjectionInputError("snapshot item is not a valid study session");
  }
}

async function replaceSessions(
  tx: L4Transaction,
  projectionVersion: number,
  userId: string,
  items: readonly StudySessionSnapshotItem[],
): Promise<void> {
  await tx`
    DELETE FROM learner_home_study_sessions
    WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid
  `;
  for (const item of items) {
    const durationSeconds = item.durationMin === null ? null : item.durationMin * 60;
    await tx`
      INSERT INTO learner_home_study_sessions (
        projection_version, user_id, session_id, topic_id, subject_id,
        correct_count, wrong_count, blank_count, duration_seconds, completed_at
      ) VALUES (
        ${projectionVersion}, ${userId}::uuid, ${item.studySessionId.toLowerCase()}::uuid, ${item.topicId}, ${item.subjectId},
        ${item.correct}, ${item.wrong}, ${item.blank}, ${durationSeconds}, ${`${item.date}T00:00:00.000Z`}::timestamptz
      )
    `;
  }
}

export async function attachStudySessionSnapshot(sql: postgres.Sql, o: AttachStudySessionSnapshotOptions): Promise<AttachOutcome> {
  if (!isUuid(o.userId)) throw new InvalidProjectionInputError("userId must be a UUID");
  assertSnapshotItems(o.items);
  const userId = o.userId.toLowerCase();

  return attachSnapshotAtWatermark(sql, {
    projection: o.projection,
    sourceName: o.sourceName,
    sourceStream: o.sourceStream ?? userId,
    userId,
    bootstrapMode: o.bootstrapMode,
    watermark: o.watermark,
    applySnapshot: (tx) => replaceSessions(tx, o.projection.version, userId, o.items),
    projector: createStudySessionProjector(o.projection),
    retry: o.retry,
    asOf: o.asOf,
    hooks: o.hooks,
  });
}
