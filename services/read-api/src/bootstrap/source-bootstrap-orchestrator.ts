/**
 * @fileoverview W4-J-T04 (generalised in W4-L) — the end-to-end historical bootstrap of ONE learner for ONE ordered source.
 *
 * Composes the three W4-J components in strict sequence and never skips a step:
 *  1. preconditions: the Account owner states the learner eligible, then the Preparation owner names the baseline;
 *  2. snapshot: every page of the learner's snapshot from the SOURCE's owner, watermark-consistent, bounded restarts;
 *  3. attachment: one all-or-nothing L4 replace-at-watermark write of that source's rows.
 * Nothing is written to L4 unless steps 1 and 2 both succeeded. Every outcome is RETURNED as a discriminated union; a component
 * that throws unexpectedly is mapped to a typed `failed` outcome for its stage. Failure messages carry only outcome labels and
 * error class names, never a learner, preparation or item identifier.
 *
 * One learner per call, no loop and no scheduling. The runtime composes one orchestrator PER SOURCE (the study-session one, the
 * planner one and, since W4-M, the exams one) over the same precondition resolver; each source's fetcher and attacher stay that
 * source's own.
 *
 * `preparationId` is a precondition gate at this projection version: the L4 rows are keyed by learner only, so the id is
 * returned in the outcome but not persisted (adding it to L4 is M14 follow-up work).
 */

import type { SourceTraceContext } from "../sources/http-source-client.js";
import type { SourceL4SnapshotAttacher } from "./l4-snapshot-attacher.js";
import type { PagedSnapshotFetchRequest, PagedSnapshotFetchResult } from "./paged-snapshot-fetcher.js";
import type { PreconditionResolver } from "./precondition-resolver.js";
import { BootstrapInvariantError, type BootstrapFailureCode, type BootstrapOrchestrationResult } from "./types.js";

export interface SourceSnapshotFetcher<TItem> {
  fetchSnapshot(request: PagedSnapshotFetchRequest): Promise<PagedSnapshotFetchResult<TItem>>;
}

export interface SourceBootstrapOrchestratorDeps<TItem> {
  readonly preconditions: PreconditionResolver;
  readonly fetcher: SourceSnapshotFetcher<TItem>;
  readonly attacher: SourceL4SnapshotAttacher<TItem>;
}

export interface SourceBootstrapRequest {
  readonly userId: string;
  /** Optional floor forwarded to the snapshot retrieval: a snapshot below this stream sequence is treated as stale. */
  readonly minimumStreamSequence?: number;
  readonly context?: SourceTraceContext;
}

export interface SourceBootstrapOrchestrator {
  bootstrapLearner(request: SourceBootstrapRequest): Promise<BootstrapOrchestrationResult>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const errorName = (e: unknown): string => (e instanceof Error ? e.name : "NonError");

export function createSourceBootstrapOrchestrator<TItem>(deps: SourceBootstrapOrchestratorDeps<TItem>): SourceBootstrapOrchestrator {
  const failed = (userId: string, code: BootstrapFailureCode, message: string): BootstrapOrchestrationResult => ({ status: "failed", userId, code, message });

  return {
    async bootstrapLearner(request: SourceBootstrapRequest): Promise<BootstrapOrchestrationResult> {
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
