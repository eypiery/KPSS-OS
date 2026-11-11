/**
 * @fileoverview W4-N — attaches ONE verified, fully assembled insight snapshot (every insight of the learner, all statuses) to the
 * operational L4 store: the generic W4-J attacher core bound to the W4-N replace-at-watermark helper. All-or-nothing in one L4
 * transaction; outcomes are returned exactly like the other attachers'.
 */

import type { InsightLiveState } from "@kpss/contracts";
import type postgres from "postgres";
import { attachAnalyticsInsightSnapshot, type AttachAnalyticsInsightSnapshotOptions } from "../projection/analytics-insight-snapshot.js";
import type { AttachOutcome } from "../projection/apply-engine.js";
import type { BootstrapMode, ProjectionIdentity, RetryPolicy } from "../projection/model.js";
import { createSourceL4SnapshotAttacher, type SourceL4SnapshotAttacher } from "./l4-snapshot-attacher.js";

export type InsightsL4AttachFunction = (sql: postgres.Sql, options: AttachAnalyticsInsightSnapshotOptions) => Promise<AttachOutcome>;

export interface InsightsSnapshotAttacherOptions {
  readonly sql: postgres.Sql;
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly bootstrapMode: BootstrapMode;
  readonly retry: RetryPolicy;
  /** Test seam; defaults to the W4-N helper. */
  readonly attach?: InsightsL4AttachFunction;
}

export type InsightsSnapshotAttacher = SourceL4SnapshotAttacher<InsightLiveState>;

export function createInsightsSnapshotAttacher(options: InsightsSnapshotAttacherOptions): InsightsSnapshotAttacher {
  const attach = options.attach ?? attachAnalyticsInsightSnapshot;
  return createSourceL4SnapshotAttacher<InsightLiveState>({
    sql: options.sql,
    projection: options.projection,
    sourceName: options.sourceName,
    bootstrapMode: options.bootstrapMode,
    retry: options.retry,
    attach: (sql, { items, ...rest }) => attach(sql, { ...rest, insights: items }),
  });
}
