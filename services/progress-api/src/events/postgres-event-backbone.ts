/**
 * @fileoverview Local PostgreSQL {@link EventBackbone} adapter for `DEV_READY`
 * (MIGRATION_ROADMAP §M9.3 Phase 16-18). Replaceable — the relay only knows the
 * port. Runs against `EVENT_BACKBONE_DATABASE_URL` (a distinct logical DB).
 */

import type postgres from "postgres";
import {
  isEnrichedEventEnvelope,
  validateStudySessionCompletedV2Event,
  STUDY_SESSION_COMPLETED_EVENT_TYPE,
  type EnrichedEventEnvelope,
} from "@kpss/contracts";
import type { EventBackbone, PublishResult } from "./event-backbone.js";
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
 * concrete `study.session.completed` v2 gate additionally when the discriminant
 * matches. A malformed event never enters transport (Phase 18).
 */
export function assertPublishable(event: unknown): asserts event is EnrichedEventEnvelope<unknown> & EnvelopeShape {
  if (!isEnrichedEventEnvelope(event)) {
    throw new Error("EventBackbone.publish: event is not a valid strict EnrichedEventEnvelope");
  }
  const e = event as unknown as { type?: unknown; version?: unknown };
  if (e.type === STUDY_SESSION_COMPLETED_EVENT_TYPE && typeof e.version === "string" && e.version.startsWith("2.")) {
    if (!validateStudySessionCompletedV2Event(event)) {
      throw new Error("EventBackbone.publish: study.session.completed 2.x event failed concrete v2 validation");
    }
  }
}

export class PostgresEventBackbone implements EventBackbone {
  constructor(private readonly sql: postgres.Sql) {}

  async publish(event: EnrichedEventEnvelope<unknown>): Promise<PublishResult> {
    assertPublishable(event);
    const shaped = event as unknown as EnvelopeShape;
    const hash = canonicalHash(event);

    const inserted = await this.sql`
      INSERT INTO event_backbone.messages (
        event_id, event_type, contract_version, producer, aggregate_type, aggregate_id, envelope, envelope_hash
      ) VALUES (
        ${shaped.eventId}::uuid, ${shaped.type}, ${shaped.version}, ${shaped.producer},
        ${shaped.aggregateType ?? null}, ${shaped.aggregateId ?? null},
        ${JSON.stringify(event)}::jsonb, ${hash}
      )
      ON CONFLICT (event_id) DO NOTHING
      RETURNING event_id
    `;

    if (inserted.length === 1) {
      return { outcome: "PUBLISHED", eventId: shaped.eventId };
    }

    // Id already present — accept ONLY if the stored bytes are semantically identical.
    const existing = await this.sql<{ envelope_hash: string }[]>`
      SELECT envelope_hash FROM event_backbone.messages WHERE event_id = ${shaped.eventId}::uuid
    `;
    if (existing[0]?.envelope_hash === hash) {
      return { outcome: "ALREADY_PRESENT", eventId: shaped.eventId };
    }
    throw new Error(
      `EventBackbone.publish: eventId ${shaped.eventId} already stored with DIFFERENT content — refusing to overwrite (fail closed)`,
    );
  }
}
