/**
 * @fileoverview W4-J-T03 — attaches ONE verified, fully assembled snapshot to the operational L4 store.
 *
 * All-or-nothing and idempotent by construction: the write is delegated to the W4-I replace-at-watermark helper, which
 * replaces the learner's rows and advances the checkpoint inside ONE L4 transaction (a throw rolls both back). Re-attaching
 * the same payload replaces the rows with identical rows at the same watermark; an older watermark is refused by the store.
 * Outcomes are RETURNED; a store failure never leaks its raw message (only the error class name).
 */

import type postgres from "postgres";
import type { AttachOutcome } from "../projection/apply-engine.js";
import {
  attachStudySessionSnapshot,
  type AttachStudySessionSnapshotOptions,
} from "../projection/study-session-snapshot.js";
import type { BootstrapMode, ProjectionIdentity, RetryPolicy, StreamState } from "../projection/model.js";
import { assertStudySessionSnapshotPayload, type ProgressSnapshotWatermark, type StudySessionSnapshotPayload } from "./types.js";

export type L4AttachFunction = (sql: postgres.Sql, options: AttachStudySessionSnapshotOptions) => Promise<AttachOutcome>;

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
  | { readonly status: "attached"; readonly userId: string; readonly watermark: ProgressSnapshotWatermark; readonly itemCount: number; readonly streamState: StreamState }
  /** The learner is fenced (purged): nothing was written. */
  | { readonly status: "fenced"; readonly userId: string }
  | { readonly status: "failed"; readonly userId: string; readonly code: "ATTACHMENT_FAILED"; readonly message: string };

export interface L4SnapshotAttacher {
  attachSnapshot(payload: StudySessionSnapshotPayload): Promise<L4SnapshotAttachResult>;
}

export function createL4SnapshotAttacher(options: L4SnapshotAttacherOptions): L4SnapshotAttacher {
  const attach = options.attach ?? attachStudySessionSnapshot;

  return {
    async attachSnapshot(payload: StudySessionSnapshotPayload): Promise<L4SnapshotAttachResult> {
      assertStudySessionSnapshotPayload(payload);
      const userId = payload.userId.toLowerCase();
      try {
        const outcome = await attach(options.sql, {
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
