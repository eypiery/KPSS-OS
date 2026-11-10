/**
 * @fileoverview W4-L — attaches ONE verified, fully assembled planner snapshot (every program day of the learner, each with all
 * of its tasks) to the operational L4 store: the generic W4-J attacher core bound to the W4-L replace-at-watermark helper.
 * All-or-nothing in one L4 transaction; outcomes are returned exactly like the study-session attacher's.
 */

import type { PlannerDayState } from "@kpss/contracts";
import type postgres from "postgres";
import type { AttachOutcome } from "../projection/apply-engine.js";
import type { BootstrapMode, ProjectionIdentity, RetryPolicy } from "../projection/model.js";
import { attachPlannerDaySnapshot, type AttachPlannerDaySnapshotOptions } from "../projection/planner-day-snapshot.js";
import { createSourceL4SnapshotAttacher, type SourceL4SnapshotAttacher } from "./l4-snapshot-attacher.js";

export type PlannerL4AttachFunction = (sql: postgres.Sql, options: AttachPlannerDaySnapshotOptions) => Promise<AttachOutcome>;

export interface PlannerSnapshotAttacherOptions {
  readonly sql: postgres.Sql;
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly bootstrapMode: BootstrapMode;
  readonly retry: RetryPolicy;
  /** Test seam; defaults to the W4-L helper. */
  readonly attach?: PlannerL4AttachFunction;
}

export type PlannerSnapshotAttacher = SourceL4SnapshotAttacher<PlannerDayState>;

export function createPlannerSnapshotAttacher(options: PlannerSnapshotAttacherOptions): PlannerSnapshotAttacher {
  const attach = options.attach ?? attachPlannerDaySnapshot;
  return createSourceL4SnapshotAttacher<PlannerDayState>({
    sql: options.sql,
    projection: options.projection,
    sourceName: options.sourceName,
    bootstrapMode: options.bootstrapMode,
    retry: options.retry,
    attach: (sql, { items, ...rest }) => attach(sql, { ...rest, days: items }),
  });
}
