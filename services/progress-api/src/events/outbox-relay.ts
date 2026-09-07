/**
 * @fileoverview The M9.3 Progress outbox relay (MIGRATION_ROADMAP §M9.3 Phase
 * 20-23). Owned by the Progress DB / runtime. Continuous drain, bounded claim
 * (`FOR UPDATE SKIP LOCKED`), publish-BEFORE-mark, at-least-once. No 2PC, no
 * exactly-once. It NEVER rebuilds an event — it replays the persisted envelope.
 */

import type postgres from "postgres";
import type { EnrichedEventEnvelope } from "@kpss/contracts";
import type { EventBackbone } from "./event-backbone.js";
import { claimOutboxBatch, markOutboxProcessed, markOutboxFailed } from "./progress-outbox-store.js";

export interface RelayDrainResult {
  claimed: number;
  published: number;
  alreadyPresent: number;
  failed: number;
  /** eventIds that failed this pass (stay unprocessed for a later run). */
  failedEventIds: string[];
}

const EMPTY: RelayDrainResult = { claimed: 0, published: 0, alreadyPresent: 0, failed: 0, failedEventIds: [] };

/**
 * Drain ONE bounded batch. The claim transaction stays open across publish +
 * mark so a concurrent relay cannot re-claim the same rows; the row is marked
 * processed ONLY after `backbone.publish` resolves. A publish/validation failure
 * increments `attempt_count` once and leaves `processed_at` NULL (Phase 21/26) —
 * it does not abort the batch.
 */
export async function relayDrainOnce(
  progressSql: postgres.Sql,
  backbone: EventBackbone,
  options: { batchSize?: number } = {},
): Promise<RelayDrainResult> {
  const result = await progressSql.begin(async (tx) => {
    const rows = await claimOutboxBatch(tx, options.batchSize);
    if (rows.length === 0) return { ...EMPTY };

    const out: RelayDrainResult = { claimed: rows.length, published: 0, alreadyPresent: 0, failed: 0, failedEventIds: [] };
    for (const row of rows) {
      try {
        const publishResult = await backbone.publish(row.envelope as EnrichedEventEnvelope<unknown>);
        // publish succeeded (or was a safe identical duplicate) -> mark processed
        await markOutboxProcessed(tx, row.eventId);
        if (publishResult.outcome === "ALREADY_PRESENT") out.alreadyPresent += 1;
        else out.published += 1;
      } catch (err) {
        await markOutboxFailed(tx, row.eventId, err);
        out.failed += 1;
        out.failedEventIds.push(row.eventId);
      }
    }
    return out;
  });
  return result as RelayDrainResult;
}
