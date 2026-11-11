/**
 * @fileoverview The ONE same-transaction writer of the Analytics-owned
 * `domain_outbox` (W4-N; mirrors the Progress `progress-outbox-writer.ts`). An
 * authoritative insights write passes its own transaction handle plus an
 * already-materialized, already-validated enriched envelope; this writes the
 * outbox row in that SAME transaction (no application-level dual write). The
 * relay replays exactly the persisted envelope.
 */

import type postgres from "postgres";
import type { EnrichedEventEnvelope } from "@kpss/contracts";

/** The caller's transaction handle — the row commits or rolls back with the write. */
export type OutboxTransaction = postgres.TransactionSql;

export async function insertAnalyticsOutboxEvent(
  tx: OutboxTransaction,
  event: EnrichedEventEnvelope<unknown>,
): Promise<void> {
  await tx`
    INSERT INTO domain_outbox (
      event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope
    ) VALUES (
      ${event.eventId}::uuid, ${event.type}, ${event.version},
      ${event.aggregateType}, ${event.aggregateId}, ${JSON.stringify(event)}::jsonb
    )
  `;
}
