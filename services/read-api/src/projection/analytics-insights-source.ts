/**
 * @fileoverview W4-N — the production ordered-source binding for the Analytics `insight.changed` v1 stream
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2 / §3).
 *
 * One stream per learner (`aggregateId` = the learner, as the Analytics producer guarantees), producer-assigned gapless sequence
 * (`aggregateVersion`), and SNAPSHOT_REQUIRED: a learner's first insight event never projects on its own — it buffers until the
 * historical bootstrap attaches the learner's insight snapshot, then the buffered tail drains in order (§R9 / §R10).
 */

import { INSIGHT_CHANGED_EVENT_TYPE, INSIGHT_CHANGED_V1_CONTRACT_MAJOR } from "@kpss/contracts";
import { defineOrderedSourceBinding, type OrderedSourceBinding } from "./ordered-source.js";

/** The L4 source name of the Analytics insight stream (also the checkpoint key's `source_name`). */
export const ANALYTICS_INSIGHTS_SOURCE_NAME = "analytics.insights";

/** The trusted owner is the producer-validated `payload.userId`; anything else is unroutable. */
function payloadUserId(envelope: Record<string, unknown>): string | null {
  const payload = envelope.payload as { userId?: unknown } | undefined;
  return typeof payload?.userId === "string" ? payload.userId : null;
}

export function analyticsInsightsSourceBinding(): OrderedSourceBinding {
  return defineOrderedSourceBinding({
    sourceName: ANALYTICS_INSIGHTS_SOURCE_NAME,
    orderingModel: "PRODUCER_SEQUENCE",
    subscription: { eventType: INSIGHT_CHANGED_EVENT_TYPE, contractMajor: INSIGHT_CHANGED_V1_CONTRACT_MAJOR },
    bootstrapMode: "SNAPSHOT_REQUIRED",
    userIdOf: payloadUserId,
  });
}
