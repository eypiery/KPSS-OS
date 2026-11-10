/**
 * @fileoverview W4-L — the production ordered-source binding for the Planner `planner.day.changed` v1 stream
 * (docs/architecture/W4L_PLANNER_SOURCE.md §1 / §4).
 *
 * One stream per learner (`aggregateId` = the learner, as the Planner producer guarantees), producer-assigned gapless sequence
 * (`aggregateVersion`), and SNAPSHOT_REQUIRED: a learner's first planner event never projects on its own — it buffers until the
 * historical bootstrap attaches the learner's planner snapshot, then the buffered tail drains in order (§R9 / §R10).
 */

import { PLANNER_DAY_CHANGED_EVENT_TYPE, PLANNER_DAY_CHANGED_V1_CONTRACT_MAJOR } from "@kpss/contracts";
import { defineOrderedSourceBinding, type OrderedSourceBinding } from "./ordered-source.js";

/** The L4 source name of the Planner day stream (also the checkpoint key's `source_name`). */
export const PLANNER_DAYS_SOURCE_NAME = "planner.days";

/** The trusted owner is the producer-validated `payload.userId`; anything else is unroutable (quarantined by event id). */
function payloadUserId(envelope: Record<string, unknown>): string | null {
  const payload = envelope.payload as { userId?: unknown } | undefined;
  return typeof payload?.userId === "string" ? payload.userId : null;
}

export function plannerDaysSourceBinding(): OrderedSourceBinding {
  return defineOrderedSourceBinding({
    sourceName: PLANNER_DAYS_SOURCE_NAME,
    orderingModel: "PRODUCER_SEQUENCE",
    subscription: { eventType: PLANNER_DAY_CHANGED_EVENT_TYPE, contractMajor: PLANNER_DAY_CHANGED_V1_CONTRACT_MAJOR },
    bootstrapMode: "SNAPSHOT_REQUIRED",
    userIdOf: payloadUserId,
  });
}
