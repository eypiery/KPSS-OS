/**
 * @fileoverview The source-agnostic vocabulary of the W4-B ordered-stream consumer
 * substrate (PLATFORM_ARCHITECTURE §R8 / §R9 / §R10, §C10 / §C11).
 *
 * ORDERED STREAMS ONLY. Every event the apply engine accepts carries a stable event
 * id, a source name, a source STREAM identity and a PRODUCER-OWNED monotonic sequence
 * (`aggregateVersion`). Correctness comes from that sequence — never from the
 * backbone's retrieval order, arrival order, timestamps or event ids.
 *
 * Nothing here knows any concrete source (no Progress, no Planner, no Learning), and
 * nothing here knows a Preparation: the reliability substrate is keyed by
 * (projection, version, source, stream).
 */

import type postgres from "postgres";
import { InvalidProjectionInputError } from "./errors.js";

/** The ONE L4 transaction handle a projector effect must write through. */
export type L4Transaction = postgres.TransactionSql;

export const STREAM_STATES = ["WARMING", "LIVE", "GAP", "QUARANTINED"] as const;
export type StreamState = (typeof STREAM_STATES)[number];

/**
 * How an ordered stream is baselined:
 *  - `SNAPSHOT_REQUIRED`: the source has pre-stream state that exists only in a snapshot; the
 *    stream stays WARMING (events are durably buffered, nothing is applied) until a baseline is
 *    attached at a watermark W.
 *  - `FROM_ZERO`: the stream's first event is sequence 1 and no pre-stream state exists.
 */
export const BOOTSTRAP_MODES = ["SNAPSHOT_REQUIRED", "FROM_ZERO"] as const;
export type BootstrapMode = (typeof BOOTSTRAP_MODES)[number];

export const QUARANTINE_STATES = ["QUARANTINED", "RESOLVED_BY_REDRIVE", "RESOLVED_BY_SNAPSHOT"] as const;
export type QuarantineState = (typeof QUARANTINE_STATES)[number];

/** A projection execution: its name AND its version (`v_old` / `v_next` coexist). */
export interface ProjectionIdentity {
  readonly name: string;
  readonly version: number;
}

const NAME_RE = /^[a-z][a-z0-9_.-]{0,63}$/;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const MAX_STREAM_LENGTH = 128;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export function assertProjectionIdentity(p: ProjectionIdentity): void {
  if (typeof p !== "object" || p === null || typeof p.name !== "string" || !NAME_RE.test(p.name)) {
    throw new InvalidProjectionInputError("projection name must match ^[a-z][a-z0-9_.-]{0,63}$");
  }
  if (!Number.isSafeInteger(p.version) || p.version < 1) {
    throw new InvalidProjectionInputError("projection version must be an integer >= 1");
  }
}

export function assertSourceName(name: string): void {
  if (typeof name !== "string" || !NAME_RE.test(name)) {
    throw new InvalidProjectionInputError("source name must match ^[a-z][a-z0-9_.-]{0,63}$");
  }
}

export function assertSourceStream(stream: string): void {
  if (typeof stream !== "string" || stream.length < 1 || stream.length > MAX_STREAM_LENGTH || /[\u0000-\u001f]/.test(stream)) {
    throw new InvalidProjectionInputError("source stream must be 1-128 printable characters");
  }
}

/** True iff `value` is a producer sequence the engine can order by: a safe integer >= 1. */
export function isProducerSequence(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

/** One ordered event, as the apply engine consumes it. */
export interface OrderedStreamEvent {
  /** Stable event id (UUID) — transport identity only; never an ordering signal. */
  readonly eventId: string;
  readonly sourceName: string;
  /** The producer's ordered stream identity (e.g. a learner id for a learner-scoped source). */
  readonly sourceStream: string;
  /** Trusted owner of the stream where the projection is user-owned; `null` otherwise. */
  readonly userId: string | null;
  /** PRODUCER-owned monotonic sequence (`aggregateVersion`), integer >= 1. */
  readonly sequence: number;
  /** When the source fact happened (ISO-8601), used only for freshness metadata. */
  readonly occurredAt: string | null;
  /** The validated, bounded envelope — kept in the gap buffer / quarantine for replay. */
  readonly envelope: unknown;
}

/**
 * The effect of ONE event on a projection. It is invoked INSIDE the engine's single L4
 * transaction and MUST write through `tx` — never through another connection — so the
 * effect and the checkpoint advance are one atomic unit.
 *
 * Throw {@link PoisonEventError} for a deterministically bad event (quarantined at once);
 * any other thrown error is retried per the {@link RetryPolicy} and then quarantined.
 */
export interface OrderedProjector {
  applyEvent(tx: L4Transaction, event: OrderedStreamEvent): Promise<void>;
}

/**
 * C11: retries are bounded and observable, never infinite. NO platform-wide number is
 * canonized — the caller supplies the bound (REQUIRED, no default).
 */
export interface RetryPolicy {
  readonly maxAttempts: number;
}

export function assertRetryPolicy(policy: RetryPolicy): void {
  if (typeof policy !== "object" || policy === null || !Number.isSafeInteger(policy.maxAttempts) || policy.maxAttempts < 1) {
    throw new InvalidProjectionInputError("retry policy requires an explicit integer maxAttempts >= 1");
  }
}

/** Test seam: runs INSIDE the L4 transaction just before it commits (a crash-window failpoint). */
export interface ApplyHooks {
  beforeCommit?: () => void | Promise<void>;
}

export interface StreamAddress {
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly sourceStream: string;
}
