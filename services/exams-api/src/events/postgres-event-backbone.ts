/**
 * @fileoverview W4-M Exams mirror of Progress `events/postgres-event-backbone.ts` — Local PostgreSQL {@link EventBackbone} adapter for `DEV_READY`
 * (MIGRATION_ROADMAP §M9.3 Phase 16-18). Replaceable — the relay only knows the
 * port. Runs against `EVENT_BACKBONE_DATABASE_URL` (a distinct logical DB, shared
 * with the Progress relay — the SAME transport-only `event_backbone` schema).
 *
 * Backbone-neutral (§J30): it accepts ANY valid strict `EnrichedEventEnvelope`.
 * The Exams restriction to `assessment.exam.changed` v1 lives at the source relay
 * boundary (`exams-source-contract.ts`), NOT here. The concrete
 * `assessment.exam.changed` v1 gate runs additionally when the discriminant matches.
 *
 * `options.signal` propagation is REAL: an in-flight `INSERT` / `SELECT` is
 * cancelled via `postgres.js` `PendingQuery.cancel()` (backend `pg_cancel_backend`,
 * SQLSTATE `57014`) — never a cosmetic race that leaks an uncancellable query.
 */

import type postgres from "postgres";
import {
  isEnrichedEventEnvelope,
  validateAssessmentExamChangedEvent,
  ASSESSMENT_EXAM_CHANGED_EVENT_TYPE,
  type EnrichedEventEnvelope,
} from "@kpss/contracts";
import {
  PublishAbortedError,
  type EventBackbone,
  type EventBackbonePublishOptions,
  type PublishResult,
} from "./event-backbone.js";
import { canonicalHash } from "./canonical-json.js";

interface EnvelopeShape {
  eventId: string;
  type: string;
  version: string;
  producer: string;
  aggregateType?: string;
  aggregateId?: string;
}

/**
 * Validate an event for transport. Generic M9.2 strict semantics always; the
 * concrete `assessment.exam.changed` v1 gate additionally when the discriminant
 * matches. A malformed event never enters transport (Phase 18).
 */
export function assertPublishable(event: unknown): asserts event is EnrichedEventEnvelope<unknown> & EnvelopeShape {
  if (!isEnrichedEventEnvelope(event)) {
    throw new Error("EventBackbone.publish: event is not a valid strict EnrichedEventEnvelope");
  }
  const e = event as unknown as { type?: unknown; version?: unknown };
  if (e.type === ASSESSMENT_EXAM_CHANGED_EVENT_TYPE && typeof e.version === "string" && e.version.startsWith("1.")) {
    if (!validateAssessmentExamChangedEvent(event)) {
      throw new Error("EventBackbone.publish: assessment.exam.changed 1.x event failed concrete v1 validation");
    }
  }
}

export class PostgresEventBackbone implements EventBackbone {
  constructor(private readonly sql: postgres.Sql) {}

  async publish(
    event: EnrichedEventEnvelope<unknown>,
    options?: EventBackbonePublishOptions,
  ): Promise<PublishResult> {
    assertPublishable(event);
    const shaped = event as unknown as EnvelopeShape;
    const hash = canonicalHash(event);
    const signal = options?.signal;
    if (signal?.aborted) throw new PublishAbortedError("publish aborted before start");

    // W13-J3 / F-JSONB (WAVE13_EXECUTION_BRIEF §2 D-W13-7): `sql.json(...)` encodes once, so real PostgreSQL stores a
    // jsonb OBJECT (mirroring W7-T `progress-api/src/events/postgres-event-backbone.ts`). Readers tolerate both forms.
    const inserted = await this.runCancellable<{ event_id: string }[]>(
      this.sql`
        INSERT INTO event_backbone.messages (
          event_id, event_type, contract_version, producer, aggregate_type, aggregate_id, envelope, envelope_hash
        ) VALUES (
          ${shaped.eventId}::uuid, ${shaped.type}, ${shaped.version}, ${shaped.producer},
          ${shaped.aggregateType ?? null}, ${shaped.aggregateId ?? null},
          ${this.sql.json(event as never)}::jsonb, ${hash}
        )
        ON CONFLICT (event_id) DO NOTHING
        RETURNING event_id
      `,
      signal,
    );

    if (inserted.length === 1) {
      return { outcome: "PUBLISHED", eventId: shaped.eventId };
    }

    // Id already present — accept ONLY if the stored bytes are semantically identical.
    const existing = await this.runCancellable<{ envelope_hash: string }[]>(
      this.sql`SELECT envelope_hash FROM event_backbone.messages WHERE event_id = ${shaped.eventId}::uuid`,
      signal,
    );
    if (existing[0]?.envelope_hash === hash) {
      return { outcome: "ALREADY_PRESENT", eventId: shaped.eventId };
    }
    throw new Error(
      `EventBackbone.publish: eventId ${shaped.eventId} already stored with DIFFERENT content — refusing to overwrite (fail closed)`,
    );
  }

  /**
   * Await a `postgres.js` query, cancelling the real backend statement if
   * `signal` aborts. `PendingQuery.cancel()` sends a `CancelRequest` targeting
   * this query's backend PID, so a statement blocked on a lock / `pg_sleep` is
   * genuinely interrupted (SQLSTATE `57014`).
   */
  private async runCancellable<T>(
    query: postgres.PendingQuery<postgres.Row[]>,
    signal?: AbortSignal,
  ): Promise<T> {
    if (!signal) return (await query) as unknown as T;
    if (signal.aborted) {
      try {
        query.cancel();
      } catch {
        /* the query may not have reached the backend yet */
      }
      throw new PublishAbortedError("publish aborted before the query started");
    }
    const onAbort = () => {
      try {
        query.cancel();
      } catch {
        /* ignore */
      }
    };
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      return (await query) as unknown as T;
    } catch (err) {
      if (signal.aborted) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new PublishAbortedError(`publish cancelled mid-query: ${reason}`);
      }
      throw err;
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  }
}
