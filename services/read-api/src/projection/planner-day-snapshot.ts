/**
 * @fileoverview W4-L — replace-at-watermark snapshot attachment for the LearnerHome planner rows.
 *
 * Builds on the engine's generic `attachSnapshotAtWatermark`: in ONE L4 transaction the learner's existing
 * `learner_home_planner_days` / `learner_home_planner_tasks` rows for the projection version are replaced by the snapshot's
 * days (each with all of its tasks), and `projection_checkpoints` is advanced to the snapshot watermark W by the engine itself.
 * Events with `stream_sequence <= W` are afterwards skipped as duplicates by `applyOrderedEvent`; events `> W` are projected
 * (and any buffered tail drained). The rows are written by the projector's own `replacePlannerDay`, so a snapshot day and an
 * event carrying the same state produce identical rows.
 */

import { isPlannerDayState, type PlannerDayState } from "@kpss/contracts";
import type postgres from "postgres";
import { attachSnapshotAtWatermark, type AttachOutcome } from "./apply-engine.js";
import { InvalidProjectionInputError } from "./errors.js";
import { createPlannerDayProjector, hasDuplicateTaskIds, replacePlannerDay } from "./planner-day-projector.js";
import { isUuid, type ApplyHooks, type BootstrapMode, type L4Transaction, type ProjectionIdentity, type RetryPolicy } from "./model.js";

export interface AttachPlannerDaySnapshotOptions {
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  /** The ordered stream the checkpoint is keyed by; defaults to the user id (the learner stream). */
  readonly sourceStream?: string;
  readonly userId: string;
  readonly bootstrapMode: BootstrapMode;
  /** The source watermark W the whole `days` batch is consistent with (integer >= 0). */
  readonly watermark: number;
  /** The COMPLETE planner state of the learner (empty = the learner has no program). */
  readonly days: readonly PlannerDayState[];
  readonly retry: RetryPolicy;
  readonly asOf?: string | null;
  readonly hooks?: ApplyHooks;
}

function assertSnapshotDays(userId: string, days: readonly PlannerDayState[]): void {
  if (!Array.isArray(days)) throw new InvalidProjectionInputError("snapshot days must be an array");
  const dayIds = new Set<string>();
  const dates = new Set<string>();
  const taskIds = new Set<string>();
  for (const day of days) {
    if (!isPlannerDayState(day)) throw new InvalidProjectionInputError("snapshot day is not a valid planner day");
    if (day.userId.toLowerCase() !== userId) throw new InvalidProjectionInputError("snapshot day belongs to another learner");
    if (hasDuplicateTaskIds(day)) throw new InvalidProjectionInputError("snapshot day lists the same task twice");
    const dayId = day.programDayId.toLowerCase();
    if (dayIds.has(dayId) || dates.has(day.date)) throw new InvalidProjectionInputError("snapshot lists the same program day twice");
    dayIds.add(dayId);
    dates.add(day.date);
    for (const task of day.tasks) {
      const taskId = task.taskId.toLowerCase();
      if (taskIds.has(taskId)) throw new InvalidProjectionInputError("snapshot lists the same task on two days");
      taskIds.add(taskId);
    }
  }
}

async function replacePlannerState(tx: L4Transaction, projectionVersion: number, userId: string, days: readonly PlannerDayState[]): Promise<void> {
  await tx`DELETE FROM learner_home_planner_tasks WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid`;
  await tx`DELETE FROM learner_home_planner_days WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid`;
  for (const day of days) await replacePlannerDay(tx, projectionVersion, userId, day);
}

export async function attachPlannerDaySnapshot(sql: postgres.Sql, o: AttachPlannerDaySnapshotOptions): Promise<AttachOutcome> {
  if (!isUuid(o.userId)) throw new InvalidProjectionInputError("userId must be a UUID");
  const userId = o.userId.toLowerCase();
  assertSnapshotDays(userId, o.days);

  return attachSnapshotAtWatermark(sql, {
    projection: o.projection,
    sourceName: o.sourceName,
    sourceStream: o.sourceStream ?? userId,
    userId,
    bootstrapMode: o.bootstrapMode,
    watermark: o.watermark,
    applySnapshot: (tx) => replacePlannerState(tx, o.projection.version, userId, o.days),
    projector: createPlannerDayProjector(o.projection),
    retry: o.retry,
    asOf: o.asOf,
    hooks: o.hooks,
  });
}
