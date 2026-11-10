/**
 * @fileoverview W4-J-T03 — attaches ONE verified, fully assembled snapshot to the operational L4 store.
 *
 * All-or-nothing and idempotent by construction: the write is delegated to a replace-at-watermark helper, which replaces the
 * learner's rows and advances the checkpoint inside ONE L4 transaction (a throw rolls both back). Re-attaching the same payload
 * replaces the rows with identical rows at the same watermark; an older watermark is refused by the store. Outcomes are
 * RETURNED; a store failure never leaks its raw message (only the error class name).
 *
 * W4-L: the outcome mapping is generic over the source ({@link createSourceL4SnapshotAttacher}); the study-session attacher
 * below is that core bound to the W4-I helper, unchanged in behaviour, and the planner attacher binds it to the W4-L helper.
 */

import type postgres from "postgres";
import type { AttachOutcome } from "../projection/apply-engine.js";
import {
  attachStudySessionSnapshot,
  type AttachStudySessionSnapshotOptions,
} from "../projection/study-session-snapshot.js";
import type { BootstrapMode, ProjectionIdentity, RetryPolicy, StreamState } from "../projection/model.js";
import { assertSourceSnapshotPayload, type SnapshotWatermark, type SourceSnapshotPayload, type StudySessionSnapshotPayload } from "./types.js";

export type L4AttachFunction = (sql: postgres.Sql, options: AttachStudySessionSnapshotOptions) => Promise<AttachOutcome>;

/** What the generic core hands a source's attach helper: the checkpoint address, the watermark and the assembled items. */
export interface SourceL4AttachRequest<TItem> {
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly sourceStream: string;
  readonly userId: string;
  readonly bootstrapMode: BootstrapMode;
  readonly watermark: number;
  readonly items: readonly TItem[];
  readonly retry: RetryPolicy;
}

export type SourceL4AttachFunction<TItem> = (sql: postgres.Sql, request: SourceL4AttachRequest<TItem>) => Promise<AttachOutcome>;

export interface L4SnapshotAttacherOptions {
  readonly sql: postgres.Sql;
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly bootstrapMode: BootstrapMode;
  readonly retry: RetryPolicy;
  /** Test seam; defaults to the W4-I helper. */
  readonly attach?: L4AttachFunction;
}

export type L4SnapshotAttachResult =
  /** `streamState` is the stream state after the tail drain; QUARANTINED means the baseline landed but a buffered event is held. */
  | { readonly status: "attached"; readonly userId: string; readonly watermark: SnapshotWatermark; readonly itemCount: number; readonly streamState: StreamState }
  /** The learner is fenced (purged): nothing was written. */
  | { readonly status: "fenced"; readonly userId: string }
  | { readonly status: "failed"; readonly userId: string; readonly code: "ATTACHMENT_FAILED"; readonly message: string };

/** The attacher of one source. */
export interface SourceL4SnapshotAttacher<TItem> {
  attachSnapshot(payload: SourceSnapshotPayload<TItem>): Promise<L4SnapshotAttachResult>;
}

export interface L4SnapshotAttacher {
  attachSnapshot(payload: StudySessionSnapshotPayload): Promise<L4SnapshotAttachResult>;
}

export interface SourceL4SnapshotAttacherOptions<TItem> {
  readonly sql: postgres.Sql;
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly bootstrapMode: BootstrapMode;
  readonly retry: RetryPolicy;
  readonly attach: SourceL4AttachFunction<TItem>;
}

/** The generic, source-agnostic attacher: structural payload check, one delegated L4 write, typed outcome mapping. */
export function createSourceL4SnapshotAttacher<TItem>(options: SourceL4SnapshotAttacherOptions<TItem>): SourceL4SnapshotAttacher<TItem> {
  return {
    async attachSnapshot(payload: SourceSnapshotPayload<TItem>): Promise<L4SnapshotAttachResult> {
      assertSourceSnapshotPayload(payload);
      const userId = payload.userId.toLowerCase();
      try {
        const outcome = await options.attach(options.sql, {
          projection: options.projection,
          sourceName: options.sourceName,
          sourceStream: payload.watermark.stream,
          userId,
          bootstrapMode: options.bootstrapMode,
          watermark: payload.watermark.streamSequence,
          items: payload.items,
          retry: options.retry,
        });
        switch (outcome.outcome) {
          case "FENCED":
            return { status: "fenced", userId };
          case "ATTACHED":
            return { status: "attached", userId, watermark: payload.watermark, itemCount: payload.items.length, streamState: outcome.streamState };
          default: {
            const unknown: never = outcome;
            return { status: "failed", userId, code: "ATTACHMENT_FAILED", message: `L4 attachment returned an unknown outcome (${String((unknown as { outcome?: unknown }).outcome)})` };
          }
        }
      } catch (error) {
        const name = error instanceof Error ? error.name : "UnknownError";
        return { status: "failed", userId, code: "ATTACHMENT_FAILED", message: `L4 attachment failed (${name})` };
      }
    },
  };
}

export function createL4SnapshotAttacher(options: L4SnapshotAttacherOptions): L4SnapshotAttacher {
  const attach = options.attach ?? attachStudySessionSnapshot;
  return createSourceL4SnapshotAttacher({
    sql: options.sql,
    projection: options.projection,
    sourceName: options.sourceName,
    bootstrapMode: options.bootstrapMode,
    retry: options.retry,
    attach: (sql, request) => attach(sql, request),
  });
}
