/**
 * @fileoverview Backbone-neutral transport port for the M9.3 relay
 * (MIGRATION_ROADMAP §M9.3 / §J30). The relay depends on THIS interface, never
 * on a concrete queue. Study-session business logic never imports it or any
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

/**
 * A durable, at-least-once event transport. Publishing is idempotent by
 * `eventId`: re-publishing the identical event succeeds; publishing a DIFFERENT
 * event under an id that already exists FAILS CLOSED (never overwrites, never
 * silently drops).
 */
export interface EventBackbone {
  /**
   * Validate + durably store an event. Resolves with `PUBLISHED` or
   * `ALREADY_PRESENT`; rejects on a malformed event or an `eventId` conflict
   * with different content.
   */
  publish(event: EnrichedEventEnvelope<unknown>): Promise<PublishResult>;
}
