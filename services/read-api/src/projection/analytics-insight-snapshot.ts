/**
 * @fileoverview W4-N — replace-at-watermark snapshot attachment for the LearnerHome insight rows.
 *
 * Builds on the engine's generic `attachSnapshotAtWatermark`: in ONE L4 transaction the learner's existing
 * `learner_home_insights` rows for the projection version are replaced by the snapshot's insights (every status), and
 * `projection_checkpoints` is advanced to the snapshot watermark W by the engine itself. Events with `stream_sequence <= W` are
 * afterwards skipped as duplicates by `applyOrderedEvent`; events `> W` are projected (and any buffered tail drained). The rows
 * are written by the projector's own `upsertInsight`, so a snapshot insight and an event carrying the same state produce
 * identical rows.
 */

import { isInsightLiveState, type InsightLiveState } from "@kpss/contracts";
import type postgres from "postgres";
import { createAnalyticsInsightProjector, isStorableInsight, upsertInsight } from "./analytics-insight-projector.js";
import { attachSnapshotAtWatermark, type AttachOutcome } from "./apply-engine.js";
import { InvalidProjectionInputError } from "./errors.js";
import { isUuid, type ApplyHooks, type BootstrapMode, type L4Transaction, type ProjectionIdentity, type RetryPolicy } from "./model.js";

export interface AttachAnalyticsInsightSnapshotOptions {
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  /** The ordered stream the checkpoint is keyed by; defaults to the user id (the learner stream). */
  readonly sourceStream?: string;
  readonly userId: string;
  readonly bootstrapMode: BootstrapMode;
  /** The source watermark W the whole `insights` batch is consistent with (integer >= 0). */
  readonly watermark: number;
  /** The COMPLETE set of the learner's live insights (empty = the learner has none; a snapshot never holds a tombstone). */
  readonly insights: readonly InsightLiveState[];
  readonly retry: RetryPolicy;
  readonly asOf?: string | null;
  readonly hooks?: ApplyHooks;
}

function assertSnapshotInsights(userId: string, insights: readonly InsightLiveState[]): void {
  if (!Array.isArray(insights)) throw new InvalidProjectionInputError("snapshot insights must be an array");
  const ids = new Set<string>();
  for (const insight of insights) {
    if (!isInsightLiveState(insight)) throw new InvalidProjectionInputError("snapshot insight is not a valid live insight state");
    if (insight.userId.toLowerCase() !== userId) throw new InvalidProjectionInputError("snapshot insight belongs to another learner");
    if (!isStorableInsight(insight)) throw new InvalidProjectionInputError("snapshot insight has no storable form");
    const id = insight.insightId.toLowerCase();
    if (ids.has(id)) throw new InvalidProjectionInputError("snapshot lists the same insight twice");
    ids.add(id);
  }
}

async function replaceInsightState(tx: L4Transaction, projectionVersion: number, userId: string, insights: readonly InsightLiveState[]): Promise<void> {
  await tx`DELETE FROM learner_home_insights WHERE projection_version = ${projectionVersion} AND user_id = ${userId}::uuid`;
  for (const insight of insights) await upsertInsight(tx, projectionVersion, userId, insight);
}

export async function attachAnalyticsInsightSnapshot(sql: postgres.Sql, o: AttachAnalyticsInsightSnapshotOptions): Promise<AttachOutcome> {
  if (!isUuid(o.userId)) throw new InvalidProjectionInputError("userId must be a UUID");
  const userId = o.userId.toLowerCase();
  assertSnapshotInsights(userId, o.insights);

  return attachSnapshotAtWatermark(sql, {
    projection: o.projection,
    sourceName: o.sourceName,
    sourceStream: o.sourceStream ?? userId,
    userId,
    bootstrapMode: o.bootstrapMode,
    watermark: o.watermark,
    applySnapshot: (tx) => replaceInsightState(tx, o.projection.version, userId, o.insights),
    projector: createAnalyticsInsightProjector(o.projection),
    retry: o.retry,
    asOf: o.asOf,
    hooks: o.hooks,
  });
}
