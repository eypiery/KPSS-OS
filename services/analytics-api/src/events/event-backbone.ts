/**
 * @fileoverview W4-N Analytics mirror of Progress `events/event-backbone.ts` — Backbone-neutral transport port for the M9.3 relay
 * (MIGRATION_ROADMAP §M9.3 / §J30). The relay depends on THIS interface, never
 * on a concrete queue. Analytics business logic never imports it or any
 * adapter of it.
 *
 * The backbone is product-open: a local PostgreSQL-backed queue is a valid
 * `DEV_READY` implementation; the semantics here stay transport-agnostic.
 */

import type { EnrichedEventEnvelope } from "@kpss/contracts";

export type PublishOutcome =
  /** Stored for the first time. */
  | "PUBLISHED"
  /** The exact same event (same id, semantically-identical bytes) was already present — safe. */
  | "ALREADY_PRESENT";

export interface PublishResult {
  outcome: PublishOutcome;
  eventId: string;
}

export interface EventBackbonePublishOptions {
  /**
   * Aborts the in-flight publish. The adapter MUST propagate this into the
   * underlying transport (a real query cancellation, not a cosmetic
   * `Promise.race` that leaves an uncancellable operation running). Fired by the
   * relay worker on shutdown AND by the relay's bounded per-publish timeout.
   */
  signal?: AbortSignal;
}

/** A publish that was cancelled (worker shutdown or the bounded publish timeout). */
export class PublishAbortedError extends Error {
  readonly code = "PUBLISH_ABORTED" as const;
  constructor(message = "publish aborted") {
    super(message);
    this.name = "PublishAbortedError";
  }
}

/** A publish that exceeded the relay's bounded per-publish timeout (worker safety, NOT a business threshold). */
export class PublishTimeoutError extends Error {
  readonly code = "PUBLISH_TIMEOUT" as const;
  constructor(public readonly timeoutMs: number) {
    super(`publish exceeded the ${timeoutMs}ms worker-safety timeout and was cancelled`);
    this.name = "PublishTimeoutError";
  }
}

/**
 * A durable, at-least-once event transport. Publishing is idempotent by
 * `eventId`: re-publishing the identical event succeeds; publishing a DIFFERENT
 * event under an id that already exists FAILS CLOSED (never overwrites, never
 * silently drops).
 */
export interface EventBackbone {
  /**
   * Validate + durably store an event. Resolves with `PUBLISHED` or
   * `ALREADY_PRESENT`; rejects on a malformed event, an `eventId` conflict with
   * different content, or an aborted `options.signal` (with a
   * {@link PublishAbortedError} — the underlying transport operation is really
   * cancelled).
   */
  publish(event: EnrichedEventEnvelope<unknown>, options?: EventBackbonePublishOptions): Promise<PublishResult>;
}
