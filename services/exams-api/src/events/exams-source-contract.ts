/**
 * @fileoverview Exams source-outbox authority fence (W4-M; mirrors the Progress
 * `progress-source-contract.ts`, MIGRATION_ROADMAP §M9.3 audit gap R4).
 *
 * The shared backbone stays generic (§J30 — any valid strict
 * `EnrichedEventEnvelope`). But the Exams source outbox has an explicit, closed
 * set of approved producer contracts — exactly `assessment.exam.changed` v1 (the W4-M
 * projection source fact) — so the relay validates every claimed source row
 * against this CONTRACT REGISTRY BEFORE handing it to the backbone. An
 * unsupported / corrupt / metadata-inconsistent row is never transported; it
 * stays unprocessed for remediation.
 *
 * Future approved Exams event contracts are added to `SOURCE_CONTRACTS` — the
 * fence is never weakened to "generic strict envelope only".
 *
 * The persisted envelope remains the event CONTENT truth. The redundant source
 * columns (`event_type` / `contract_version` / `aggregate_type` / `aggregate_id`)
 * are integrity / query metadata that MUST AGREE with the envelope — they are
 * never used to reconstruct or override it.
 */

import {
  validateAssessmentExamChangedEvent,
  ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE,
  ASSESSMENT_EXAM_CHANGED_EVENT_TYPE,
  ASSESSMENT_EXAM_CHANGED_PRODUCER,
} from "@kpss/contracts";
import type { OutboxRow } from "./exams-outbox-store.js";

export interface ExamsSourceContract {
  /** The canonical semantic event type (unchanged across payload majors). */
  eventType: string;
  /** True for a `contract_version` this source is approved to transport. */
  isApprovedVersion(version: string): boolean;
  /** The approved contract major(s), for the rejection message (e.g. `v1`). */
  approvedMajorLabel: string;
  expectedProducer: string;
  expectedAggregateType: string;
  /** Full concrete-contract validation of the persisted envelope. */
  validateEnvelope(envelope: unknown): boolean;
}

/**
 * W4-M — the Exams projection source fact. Beyond the concrete v1 contract, the
 * fence asserts the cross-field rule JSON Schema cannot express: the stream key
 * (`aggregateId`) is the owning learner (`payload.userId`).
 */
const ASSESSMENT_EXAM_CHANGED_V1: ExamsSourceContract = {
  eventType: ASSESSMENT_EXAM_CHANGED_EVENT_TYPE,
  isApprovedVersion: (v) => /^1\.\d+\.\d+$/.test(v),
  approvedMajorLabel: "v1",
  expectedProducer: ASSESSMENT_EXAM_CHANGED_PRODUCER,
  expectedAggregateType: ASSESSMENT_EXAM_CHANGED_AGGREGATE_TYPE,
  validateEnvelope: (e) => validateAssessmentExamChangedEvent(e) && e.aggregateId === e.payload.userId,
};

/** The approved Exams source contracts — exactly `assessment.exam.changed` v1. Add new ones HERE — never loosen the fence. */
export const SOURCE_CONTRACTS: readonly ExamsSourceContract[] = [ASSESSMENT_EXAM_CHANGED_V1];

export type SourceRowCheck = { ok: true } | { ok: false; reason: string };

/**
 * Validate a claimed source outbox row against the approved contract registry.
 * Returns `{ ok: false, reason }` for: an unsupported event type / version /
 * producer / aggregateType, an envelope that fails concrete validation, or any
 * row↔envelope metadata mismatch.
 */
export function checkExamsSourceRow(row: OutboxRow): SourceRowCheck {
  const contract = SOURCE_CONTRACTS.find((c) => c.eventType === row.eventType);
  if (!contract) {
    return { ok: false, reason: `unsupported source event_type ${JSON.stringify(row.eventType)}` };
  }
  if (!contract.isApprovedVersion(row.contractVersion)) {
    return {
      ok: false,
      reason: `unsupported ${row.eventType} contract_version ${JSON.stringify(row.contractVersion)} (this source transports ${contract.approvedMajorLabel} only)`,
    };
  }

  const env = row.envelope;
  if (!env || typeof env !== "object" || Array.isArray(env)) {
    return { ok: false, reason: "source envelope is missing or not an object" };
  }
  const e = env as Record<string, unknown>;

  // row ↔ envelope integrity-metadata agreement (checked BEFORE concrete
  // validation so each mismatch is independently observable).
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
