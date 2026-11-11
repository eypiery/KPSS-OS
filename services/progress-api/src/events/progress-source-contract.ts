/**
 * @fileoverview Progress source-outbox authority fence (MIGRATION_ROADMAP §M9.3,
 * audit gap R4).
 *
 * The shared backbone stays generic (§J30 — any valid strict
 * `EnrichedEventEnvelope`). But the Progress source outbox has an explicit,
 * closed set of approved producer contracts — `study.session.completed` v2 (the
 * M9.3 pilot), since W4-A `study.session.changed` v1 (the study-session projection
 * source fact) and, since W4-N, `review.item.changed` v1 (the review-item projection
 * source fact, the SECOND Progress aggregate on the same outbox) — so the relay validates every claimed source row against an explicit
 * CONTRACT REGISTRY BEFORE handing it to the backbone. An unsupported / corrupt / metadata-
 * inconsistent row is never transported; it stays unprocessed for remediation.
 *
 * Future approved Progress event contracts are added to `SOURCE_CONTRACTS` — the
 * fence is never weakened to "generic strict envelope only".
 *
 * The persisted envelope remains the event CONTENT truth. The redundant source
 * columns (`event_type` / `contract_version` / `aggregate_type` / `aggregate_id`)
 * are integrity / query metadata that MUST AGREE with the envelope — they are
 * never used to reconstruct or override it.
 */

import {
  validateReviewItemChangedEvent,
  validateStudySessionChangedEvent,
  REVIEW_ITEM_CHANGED_AGGREGATE_TYPE,
  REVIEW_ITEM_CHANGED_EVENT_TYPE,
  validateStudySessionCompletedV2Event,
  STUDY_SESSION_CHANGED_AGGREGATE_TYPE,
  STUDY_SESSION_CHANGED_EVENT_TYPE,
  STUDY_SESSION_COMPLETED_EVENT_TYPE,
} from "@kpss/contracts";
import { PROGRESS_EVENT_PRODUCER, STUDY_SESSION_AGGREGATE_TYPE } from "./materialize-study-session-completed.js";
import type { OutboxRow } from "./progress-outbox-store.js";

export interface ProgressSourceContract {
  /** The canonical semantic event type (unchanged across payload majors). */
  eventType: string;
  /** True for a `contract_version` this pilot is approved to transport. */
  isApprovedVersion(version: string): boolean;
  /** The approved contract major(s), for the rejection message (e.g. `v2`). */
  approvedMajorLabel: string;
  expectedProducer: string;
  expectedAggregateType: string;
  /** Full concrete-contract validation of the persisted envelope. */
  validateEnvelope(envelope: unknown): boolean;
}

const STUDY_SESSION_COMPLETED_V2: ProgressSourceContract = {
  eventType: STUDY_SESSION_COMPLETED_EVENT_TYPE,
  isApprovedVersion: (v) => /^2\.\d+\.\d+$/.test(v),
  approvedMajorLabel: "v2",
  expectedProducer: PROGRESS_EVENT_PRODUCER,
  expectedAggregateType: STUDY_SESSION_AGGREGATE_TYPE,
  validateEnvelope: (e) => validateStudySessionCompletedV2Event(e),
};

/**
 * W4-A — the projection source fact. Beyond the concrete v1 contract, the fence
 * asserts the cross-field rule JSON Schema cannot express: the stream key
 * (`aggregateId`) is the owning learner (`payload.userId`).
 */
const STUDY_SESSION_CHANGED_V1: ProgressSourceContract = {
  eventType: STUDY_SESSION_CHANGED_EVENT_TYPE,
  isApprovedVersion: (v) => /^1\.\d+\.\d+$/.test(v),
  approvedMajorLabel: "v1",
  expectedProducer: PROGRESS_EVENT_PRODUCER,
  expectedAggregateType: STUDY_SESSION_CHANGED_AGGREGATE_TYPE,
  validateEnvelope: (e) => validateStudySessionChangedEvent(e) && e.aggregateId === e.payload.userId,
};

/**
 * W4-N — the review-item projection source fact (`learner_review_items` stream). Same cross-field rule as the
 * study-session fact: the stream key (`aggregateId`) is the owning learner (`payload.userId`), for a live state and a
 * tombstone alike.
 */
const REVIEW_ITEM_CHANGED_V1: ProgressSourceContract = {
  eventType: REVIEW_ITEM_CHANGED_EVENT_TYPE,
  isApprovedVersion: (v) => /^1\.\d+\.\d+$/.test(v),
  approvedMajorLabel: "v1",
  expectedProducer: PROGRESS_EVENT_PRODUCER,
  expectedAggregateType: REVIEW_ITEM_CHANGED_AGGREGATE_TYPE,
  validateEnvelope: (e) => validateReviewItemChangedEvent(e) && e.aggregateId === e.payload.userId,
};

/** The approved Progress source contracts. Add new ones HERE — never loosen the fence. */
export const SOURCE_CONTRACTS: readonly ProgressSourceContract[] = [
  STUDY_SESSION_COMPLETED_V2,
  STUDY_SESSION_CHANGED_V1,
  REVIEW_ITEM_CHANGED_V1,
];

export type SourceRowCheck = { ok: true } | { ok: false; reason: string };

/**
 * Validate a claimed source outbox row against the approved contract registry.
 * Returns `{ ok: false, reason }` for: an unsupported event type / version /
 * producer / aggregateType, an envelope that fails concrete validation, or any
 * row↔envelope metadata mismatch.
 */
export function checkProgressSourceRow(row: OutboxRow): SourceRowCheck {
  const contract = SOURCE_CONTRACTS.find((c) => c.eventType === row.eventType);
  if (!contract) {
    return { ok: false, reason: `unsupported source event_type ${JSON.stringify(row.eventType)}` };
  }
  if (!contract.isApprovedVersion(row.contractVersion)) {
    return {
      ok: false,
      reason: `unsupported ${row.eventType} contract_version ${JSON.stringify(row.contractVersion)} (this pilot transports ${contract.approvedMajorLabel} only)`,
    };
  }

  const env = row.envelope;
  if (!env || typeof env !== "object" || Array.isArray(env)) {
    return { ok: false, reason: "source envelope is missing or not an object" };
  }
  const e = env as Record<string, unknown>;

  // row ↔ envelope integrity-metadata agreement (checked BEFORE concrete
  // validation so each mismatch is independently observable) — no silent
  // mismatch, and the redundant columns never reconstruct/override the envelope.
  const mismatches: string[] = [];
  if (row.eventId !== e.eventId) mismatches.push(`event_id ${row.eventId} != envelope.eventId ${String(e.eventId)}`);
  if (row.eventType !== e.type) mismatches.push(`event_type ${row.eventType} != envelope.type ${String(e.type)}`);
  if (row.contractVersion !== e.version) {
    mismatches.push(`contract_version ${row.contractVersion} != envelope.version ${String(e.version)}`);
  }
  if (row.aggregateType !== e.aggregateType) {
    mismatches.push(`aggregate_type ${row.aggregateType} != envelope.aggregateType ${String(e.aggregateType)}`);
  }
  if (row.aggregateId !== e.aggregateId) {
    mismatches.push(`aggregate_id ${row.aggregateId} != envelope.aggregateId ${String(e.aggregateId)}`);
  }
  if (mismatches.length > 0) {
    return { ok: false, reason: `source row/envelope metadata mismatch: ${mismatches.join("; ")}` };
  }

  if (!contract.validateEnvelope(env)) {
    return { ok: false, reason: `source envelope failed concrete ${row.eventType} validation` };
  }
  if (e.producer !== contract.expectedProducer) {
    return {
      ok: false,
      reason: `unexpected producer ${JSON.stringify(e.producer)} (expected ${JSON.stringify(contract.expectedProducer)})`,
    };
  }
  if (e.aggregateType !== contract.expectedAggregateType) {
    return {
      ok: false,
      reason: `unexpected aggregateType ${JSON.stringify(e.aggregateType)} (expected ${JSON.stringify(contract.expectedAggregateType)})`,
    };
  }

  return { ok: true };
}
