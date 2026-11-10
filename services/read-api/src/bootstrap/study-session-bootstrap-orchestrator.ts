/**
 * @fileoverview W4-J-T04 — the end-to-end historical study-session bootstrap for ONE learner.
 *
 * Composes the three W4-J components in strict sequence and never skips a step:
 *  1. preconditions (T02): the Account owner states the learner eligible, then the Preparation owner names the baseline;
 *  2. snapshot (T03): every page of the learner's Progress snapshot, watermark-consistent, bounded restarts;
 *  3. attachment (T03): one all-or-nothing L4 replace-at-watermark write.
 * Nothing is written to L4 unless steps 1 and 2 both succeeded. Every outcome is RETURNED as a discriminated union; a
 * component that throws unexpectedly is mapped to a typed `failed` outcome for its stage. Failure messages carry only
 * outcome labels and error class names, never a learner, preparation or session identifier.
 *
 * One learner per call, no loop and no scheduling: choosing which learners to bootstrap, and when, belongs to the caller.
 *
 * `preparationId` is a precondition gate at this projection version: the W4-I L4 rows are keyed by learner only, so the id is
 * returned in the outcome but not persisted (adding it to L4 is M14 follow-up work).
 */

import type { SourceTraceContext } from "../sources/http-source-client.js";
import type { L4SnapshotAttacher } from "./l4-snapshot-attacher.js";
import type { PreconditionResolver } from "./precondition-resolver.js";
import type { ProgressSnapshotFetcher } from "./progress-snapshot-fetcher.js";
import { BootstrapInvariantError, type BootstrapFailureCode, type BootstrapOrchestrationResult } from "./types.js";

export interface StudySessionBootstrapOrchestratorDeps {
  readonly preconditions: PreconditionResolver;
  readonly fetcher: ProgressSnapshotFetcher;
  readonly attacher: L4SnapshotAttacher;
}

export interface StudySessionBootstrapRequest {
  readonly userId: string;
  /** Optional floor forwarded to the snapshot retrieval: a snapshot below this stream sequence is treated as stale. */
  readonly minimumStreamSequence?: number;
  readonly context?: SourceTraceContext;
}

/** The terminal outcome of one bootstrap (the shared W4-J result union). */
export type StudySessionBootstrapResult = BootstrapOrchestrationResult;

export interface StudySessionBootstrapOrchestrator {
  bootstrapLearner(request: StudySessionBootstrapRequest): Promise<StudySessionBootstrapResult>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const errorName = (e: unknown): string => (e instanceof Error ? e.name : "NonError");

export function createStudySessionBootstrapOrchestrator(deps: StudySessionBootstrapOrchestratorDeps): StudySessionBootstrapOrchestrator {
  const failed = (userId: string, code: BootstrapFailureCode, message: string): StudySessionBootstrapResult => ({ status: "failed", userId, code, message });

  return {
    async bootstrapLearner(request: StudySessionBootstrapRequest): Promise<StudySessionBootstrapResult> {
      // A malformed learner id is a caller bug, not an owner outcome: refuse it before any owner is asked.
      if (typeof request.userId !== "string" || !UUID_RE.test(request.userId)) throw new BootstrapInvariantError("userId must be a UUID");
      if (request.minimumStreamSequence !== undefined && (!Number.isSafeInteger(request.minimumStreamSequence) || request.minimumStreamSequence < 0)) {
        throw new BootstrapInvariantError("minimumStreamSequence must be a non-negative safe integer");
      }
      const userId = request.userId.toLowerCase();

      // 1. Preconditions — eligibility first, then the baseline (the resolver enforces that order).
      let precondition;
      try {
        precondition = await deps.preconditions.resolve(userId, request.context);
      } catch (e) {
        return failed(userId, "ELIGIBILITY_UNAVAILABLE", `precondition resolution threw ${errorName(e)}`);
      }
      switch (precondition.status) {
        case "ineligible":
          return { status: "skipped_ineligible", userId, reason: precondition.reason };
        case "no_baseline":
          return { status: "skipped_no_baseline", userId };
        case "failed":
          return failed(userId, precondition.code, precondition.message);
        case "ready":
          break;
      }
      const { preparationId } = precondition;

      // 2. Snapshot — all pages at one watermark, or a typed failure (never a partial snapshot).
      let snapshot;
      try {
        snapshot = await deps.fetcher.fetchSnapshot({
          userId,
          ...(request.minimumStreamSequence === undefined ? {} : { minimumStreamSequence: request.minimumStreamSequence }),
          ...(request.context === undefined ? {} : { context: request.context }),
        });
      } catch (e) {
        return failed(userId, "SNAPSHOT_UNAVAILABLE", `snapshot retrieval threw ${errorName(e)}`);
      }
      if (snapshot.status === "failed") return failed(userId, snapshot.code, snapshot.message);

      // 3. Attachment — one L4 transaction; a rollback surfaces as ATTACHMENT_FAILED.
      let attachment;
      try {
        attachment = await deps.attacher.attachSnapshot({ userId, preparationId, watermark: snapshot.watermark, items: snapshot.items });
      } catch (e) {
        return failed(userId, "ATTACHMENT_FAILED", `L4 attachment threw ${errorName(e)}`);
      }
      switch (attachment.status) {
        case "attached":
          return { status: "attached", userId, preparationId, watermark: attachment.watermark, itemCount: attachment.itemCount, streamState: attachment.streamState };
        case "fenced":
          return { status: "skipped_fenced", userId, preparationId };
        case "failed":
          return failed(userId, attachment.code, attachment.message);
      }
    },
  };
}
