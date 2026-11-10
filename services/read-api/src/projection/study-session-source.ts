/**
 * @fileoverview W4-K — the production ordered-source binding for the Progress `study.session.changed` v1 stream.
 *
 * One stream per learner (`aggregateId` = the learner, as the Progress producer guarantees), producer-assigned sequence,
 * and SNAPSHOT_REQUIRED: a learner's first event never projects on its own — it buffers until the historical bootstrap
 * attaches the learner's snapshot (W4-J), then the buffered tail drains in order (§R9 / §R10).
 */

import {
  STUDY_SESSION_CHANGED_EVENT_TYPE,
  STUDY_SESSION_CHANGED_V1_CONTRACT_MAJOR,
} from "@kpss/contracts";
import type { ProjectionIdentity } from "./model.js";
import { defineOrderedSourceBinding, type OrderedSourceBinding } from "./ordered-source.js";

/** The L4 source name of the Progress study-session stream (also the checkpoint key's `source_name`). */
export const STUDY_SESSIONS_SOURCE_NAME = "progress.study_sessions";

/** The projection this runtime maintains at its current version. */
export const LEARNER_HOME_PROJECTION: ProjectionIdentity = { name: "learner_home", version: 1 };

/** The trusted owner is the producer-validated `payload.userId`; anything else is unroutable (quarantined by event id). */
function payloadUserId(envelope: Record<string, unknown>): string | null {
  const payload = envelope.payload as { userId?: unknown } | undefined;
  return typeof payload?.userId === "string" ? payload.userId : null;
}

export function studySessionsSourceBinding(): OrderedSourceBinding {
  return defineOrderedSourceBinding({
    sourceName: STUDY_SESSIONS_SOURCE_NAME,
    orderingModel: "PRODUCER_SEQUENCE",
    subscription: { eventType: STUDY_SESSION_CHANGED_EVENT_TYPE, contractMajor: STUDY_SESSION_CHANGED_V1_CONTRACT_MAJOR },
    bootstrapMode: "SNAPSHOT_REQUIRED",
    userIdOf: payloadUserId,
  });
}
