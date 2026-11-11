/**
 * @fileoverview W4-M — the production ordered-source binding for the Assessment `assessment.exam.changed` v1 stream
 * (docs/architecture/W4M_ASSESSMENT_SOURCE.md §1 / §4).
 *
 * One stream per learner (`aggregateId` = the learner, as the Exams producer guarantees), producer-assigned gapless sequence
 * (`aggregateVersion`), and SNAPSHOT_REQUIRED: a learner's first exam event never projects on its own — it buffers until the
 * historical bootstrap attaches the learner's exams snapshot, then the buffered tail drains in order (§R9 / §R10).
 */

import { ASSESSMENT_EXAM_CHANGED_EVENT_TYPE, ASSESSMENT_EXAM_CHANGED_V1_CONTRACT_MAJOR } from "@kpss/contracts";
import { defineOrderedSourceBinding, type OrderedSourceBinding } from "./ordered-source.js";

/** The L4 source name of the Assessment exam stream (also the checkpoint key's `source_name`). */
export const ASSESSMENT_EXAMS_SOURCE_NAME = "assessment.exams";

/** The trusted owner is the producer-validated `payload.userId` (live and tombstone alike); anything else is unroutable. */
function payloadUserId(envelope: Record<string, unknown>): string | null {
  const payload = envelope.payload as { userId?: unknown } | undefined;
  return typeof payload?.userId === "string" ? payload.userId : null;
}

export function assessmentExamsSourceBinding(): OrderedSourceBinding {
  return defineOrderedSourceBinding({
    sourceName: ASSESSMENT_EXAMS_SOURCE_NAME,
    orderingModel: "PRODUCER_SEQUENCE",
    subscription: { eventType: ASSESSMENT_EXAM_CHANGED_EVENT_TYPE, contractMajor: ASSESSMENT_EXAM_CHANGED_V1_CONTRACT_MAJOR },
    bootstrapMode: "SNAPSHOT_REQUIRED",
    userIdOf: payloadUserId,
  });
}
