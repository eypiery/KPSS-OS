/**
 * @fileoverview W4-N — attaches ONE verified, fully assembled review-item snapshot (every live review item of the learner) to the
 * operational L4 store: the generic W4-J attacher core bound to the W4-N replace-at-watermark helper. All-or-nothing in one L4
 * transaction; outcomes are returned exactly like the other attachers'.
 */

import type { ReviewItemLiveState } from "@kpss/contracts";
import type postgres from "postgres";
import type { AttachOutcome } from "../projection/apply-engine.js";
import type { BootstrapMode, ProjectionIdentity, RetryPolicy } from "../projection/model.js";
import { attachProgressReviewItemSnapshot, type AttachProgressReviewItemSnapshotOptions } from "../projection/progress-review-item-snapshot.js";
import { createSourceL4SnapshotAttacher, type SourceL4SnapshotAttacher } from "./l4-snapshot-attacher.js";

export type ReviewItemL4AttachFunction = (sql: postgres.Sql, options: AttachProgressReviewItemSnapshotOptions) => Promise<AttachOutcome>;

export interface ReviewItemSnapshotAttacherOptions {
  readonly sql: postgres.Sql;
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly bootstrapMode: BootstrapMode;
  readonly retry: RetryPolicy;
  /** Test seam; defaults to the W4-N helper. */
  readonly attach?: ReviewItemL4AttachFunction;
}

export type ReviewItemSnapshotAttacher = SourceL4SnapshotAttacher<ReviewItemLiveState>;

export function createReviewItemSnapshotAttacher(options: ReviewItemSnapshotAttacherOptions): ReviewItemSnapshotAttacher {
  const attach = options.attach ?? attachProgressReviewItemSnapshot;
  return createSourceL4SnapshotAttacher<ReviewItemLiveState>({
    sql: options.sql,
    projection: options.projection,
    sourceName: options.sourceName,
    bootstrapMode: options.bootstrapMode,
    retry: options.retry,
    attach: (sql, { items, ...rest }) => attach(sql, { ...rest, reviewItems: items }),
  });
}
