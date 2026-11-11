/**
 * @fileoverview W4-M — attaches ONE verified, fully assembled exams snapshot (every live exam of the learner, each with all of
 * its subject results) to the operational L4 store: the generic W4-J attacher core bound to the W4-M replace-at-watermark
 * helper. All-or-nothing in one L4 transaction; outcomes are returned exactly like the study-session and planner attachers'.
 */

import type { AssessmentExamLiveState } from "@kpss/contracts";
import type postgres from "postgres";
import type { AttachOutcome } from "../projection/apply-engine.js";
import { attachAssessmentExamSnapshot, type AttachAssessmentExamSnapshotOptions } from "../projection/assessment-exam-snapshot.js";
import type { BootstrapMode, ProjectionIdentity, RetryPolicy } from "../projection/model.js";
import { createSourceL4SnapshotAttacher, type SourceL4SnapshotAttacher } from "./l4-snapshot-attacher.js";

export type ExamsL4AttachFunction = (sql: postgres.Sql, options: AttachAssessmentExamSnapshotOptions) => Promise<AttachOutcome>;

export interface ExamsSnapshotAttacherOptions {
  readonly sql: postgres.Sql;
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly bootstrapMode: BootstrapMode;
  readonly retry: RetryPolicy;
  /** Test seam; defaults to the W4-M helper. */
  readonly attach?: ExamsL4AttachFunction;
}

export type ExamsSnapshotAttacher = SourceL4SnapshotAttacher<AssessmentExamLiveState>;

export function createExamsSnapshotAttacher(options: ExamsSnapshotAttacherOptions): ExamsSnapshotAttacher {
  const attach = options.attach ?? attachAssessmentExamSnapshot;
  return createSourceL4SnapshotAttacher<AssessmentExamLiveState>({
    sql: options.sql,
    projection: options.projection,
    sourceName: options.sourceName,
    bootstrapMode: options.bootstrapMode,
    retry: options.retry,
    attach: (sql, { items, ...rest }) => attach(sql, { ...rest, exams: items }),
  });
}
