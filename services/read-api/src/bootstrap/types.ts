/**
 * @fileoverview W4-J domain types for historical bootstrap orchestration: learner eligibility, baseline preparation
 * resolution, snapshot pagination / watermark, and atomic L4 attachment. W4-L made the payload and the watermark generic over
 * the source (study sessions, planner days); the W4-J names remain for the study-session surface.
 *
 * Types and pure invariant guards only — no I/O, no owner call, no L4 access. Every status union is a
 * discriminated union on `status`, so a consumer must narrow before reading variant fields.
 */

import type { StudySessionSnapshotItem } from "@kpss/contracts";
import type { StreamState } from "../projection/model.js";

/** Account owner verdict on whether the learner may be materialized. */
export type LearnerAccountEligibility =
  | { readonly status: "eligible"; readonly userId: string }
  | { readonly status: "ineligible"; readonly userId: string; readonly reason: string };

/** Preparation owner verdict: the learner's stored baseline preparation, or its absence. */
export type PreparationBaselineResult =
  | { readonly status: "resolved"; readonly userId: string; readonly preparationId: string }
  | { readonly status: "absent"; readonly userId: string };

/** Position of a snapshot on its source stream; compared by the L4 store to refuse regressions (any ordered source). */
export interface SnapshotWatermark {
  readonly stream: string;
  readonly streamSequence: number;
}

/** The W4-J name of {@link SnapshotWatermark}, kept for the study-session surface. */
export type ProgressSnapshotWatermark = SnapshotWatermark;

/** One page of a paginated snapshot. `nextCursor` is opaque and null on the last page. */
export interface PaginatedSnapshotPage {
  readonly watermark: ProgressSnapshotWatermark;
  readonly items: readonly StudySessionSnapshotItem[];
  readonly nextCursor: string | null;
}

/** The fully assembled snapshot of ONE source handed to the atomic L4 attachment (W4-L: generic over the source's item). */
export interface SourceSnapshotPayload<TItem> {
  readonly userId: string;
  readonly preparationId: string;
  readonly watermark: SnapshotWatermark;
  readonly items: readonly TItem[];
}

/** The study-session snapshot payload (W4-J). */
export type StudySessionSnapshotPayload = SourceSnapshotPayload<StudySessionSnapshotItem>;

export const BOOTSTRAP_FAILURE_CODES = [
  "ELIGIBILITY_UNAVAILABLE",
  "BASELINE_UNAVAILABLE",
  "SNAPSHOT_UNAVAILABLE",
  "SNAPSHOT_WATERMARK_DRIFT",
  "ATTACHMENT_FAILED",
] as const;
export type BootstrapFailureCode = (typeof BOOTSTRAP_FAILURE_CODES)[number];

/** Terminal outcome of one learner's bootstrap; `status` is the discriminant. */
export type BootstrapOrchestrationResult =
  /** `streamState` is the L4 stream state after the tail drain (QUARANTINED means the baseline landed but a later event is held). */
  | { readonly status: "attached"; readonly userId: string; readonly preparationId: string; readonly watermark: ProgressSnapshotWatermark; readonly itemCount: number; readonly streamState: StreamState }
  | { readonly status: "skipped_ineligible"; readonly userId: string; readonly reason: string }
  | { readonly status: "skipped_no_baseline"; readonly userId: string }
  /** The learner is fenced (purged) in L4, so the store wrote nothing. */
  | { readonly status: "skipped_fenced"; readonly userId: string; readonly preparationId: string }
  | { readonly status: "failed"; readonly userId: string; readonly code: BootstrapFailureCode; readonly message: string };

/** Raised when a bootstrap value violates its structural invariant. */
export class BootstrapInvariantError extends Error {
  readonly code = "BOOTSTRAP_INVARIANT_VIOLATION" as const;
  constructor(message: string) {
    super(message);
    this.name = "BootstrapInvariantError";
  }
}

const isNonEmptyString = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

export function isProgressSnapshotWatermark(v: unknown): v is ProgressSnapshotWatermark {
  if (typeof v !== "object" || v === null) return false;
  const w = v as Record<string, unknown>;
  return isNonEmptyString(w.stream) && typeof w.streamSequence === "number" && Number.isSafeInteger(w.streamSequence) && w.streamSequence >= 0;
}

export function assertProgressSnapshotWatermark(v: unknown): asserts v is ProgressSnapshotWatermark {
  if (!isProgressSnapshotWatermark(v)) throw new BootstrapInvariantError("watermark needs a non-empty stream and a non-negative safe-integer streamSequence");
}

export function assertPaginatedSnapshotPage(v: unknown): asserts v is PaginatedSnapshotPage {
  if (typeof v !== "object" || v === null) throw new BootstrapInvariantError("snapshot page must be an object");
  const p = v as Record<string, unknown>;
  assertProgressSnapshotWatermark(p.watermark);
  if (!Array.isArray(p.items)) throw new BootstrapInvariantError("snapshot page items must be an array");
  if (p.nextCursor !== null && !isNonEmptyString(p.nextCursor)) throw new BootstrapInvariantError("nextCursor must be null or a non-empty opaque string");
}

/** Structural guard of any source's payload (the items themselves are validated by the source's L4 attach helper). */
export function assertSourceSnapshotPayload(v: unknown): asserts v is SourceSnapshotPayload<unknown> {
  if (typeof v !== "object" || v === null) throw new BootstrapInvariantError("snapshot payload must be an object");
  const p = v as Record<string, unknown>;
  if (!isNonEmptyString(p.userId)) throw new BootstrapInvariantError("payload userId must be a non-empty string");
  if (!isNonEmptyString(p.preparationId)) throw new BootstrapInvariantError("payload preparationId must be a non-empty string");
  assertProgressSnapshotWatermark(p.watermark);
  if (!Array.isArray(p.items)) throw new BootstrapInvariantError("payload items must be an array");
}

export function assertStudySessionSnapshotPayload(v: unknown): asserts v is StudySessionSnapshotPayload {
  assertSourceSnapshotPayload(v);
}

/** Pages of one snapshot must all sit at the same watermark; a drift means the pagination is no longer one snapshot. */
export function assertConsistentPageWatermarks(pages: readonly PaginatedSnapshotPage[]): ProgressSnapshotWatermark {
  const first = pages[0];
  if (first === undefined) throw new BootstrapInvariantError("a snapshot needs at least one page");
  for (const page of pages) {
    if (page.watermark.stream !== first.watermark.stream || page.watermark.streamSequence !== first.watermark.streamSequence) {
      throw new BootstrapInvariantError("snapshot pages disagree on the watermark");
    }
  }
  return first.watermark;
}

/** Narrowing guard for the result union: true for the single outcome that wrote to L4. */
export const isAttached = (r: BootstrapOrchestrationResult): r is Extract<BootstrapOrchestrationResult, { status: "attached" }> => r.status === "attached";
