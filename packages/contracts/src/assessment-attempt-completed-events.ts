/**
 * @fileoverview Canonical runtime surface of the W9-C `assessment.attempt.completed` v1 event
 * (`contracts/schema/events/assessment-attempt-completed.v1.json`; WAVE9_EXECUTION_BRIEF §2 T6, D-W9-3, §4 "W9-C").
 *
 * Emitted by the Spring Assessment context exactly once per attempt, in the submit transaction, to the assessment
 * `platform_outbox` (relay off in Wave 9; no consumer, D-W9-3). Server-only. The payload is CLOSED and BOUNDED (T6):
 * per question only `{questionVersionId, outcome}` — never the selected option, the key, the content hash or concept
 * ids (a consumer reads those from the immutable `pinned_question` row). The worst case (n = 120) stays far under the
 * foundation CHECK `pg_column_size(envelope) <= 16384` (max-size golden).
 *
 *  - {@link validateAssessmentAttemptCompletedV1Event}: the resolved schema domain (strict enriched envelope);
 *  - {@link hasAssessmentAttemptCompletedAggregateIdentity}: `aggregateId === payload.attemptId`;
 *  - {@link hasAssessmentAttemptCompletedTallyIntegrity}: sections unique and ascending, question versions unique, and the
 *    section tallies sum to exactly the per-question outcomes.
 * Parity-locked in `src/__tests__/assessment-attempt-completed-events.test.ts` and `neutral-parity.ts`.
 */

import type { EnrichedEventEnvelope } from "./events.js";
import { isEnrichedEventEnvelope } from "./events.js";
import { isAssessmentNet } from "./assessment-exam-changed-events.js";
import { QUESTION_BANK_SUBJECTS, isQuestionBankLowerUuid } from "./question-bank-contracts.js";

export const ASSESSMENT_ATTEMPT_COMPLETED_EVENT_TYPE = "assessment.attempt.completed" as const;
export const ASSESSMENT_ATTEMPT_COMPLETED_V1_CONTRACT_MAJOR = 1 as const;
export const ASSESSMENT_ATTEMPT_COMPLETED_V1_EVENT_VERSION = "1.0.0" as const;
/** The aggregate kind; `aggregateId` = `payload.attemptId`. */
export const ASSESSMENT_ATTEMPT_COMPLETED_AGGREGATE_TYPE = "assessment_attempt" as const;
/** Completion is the attempt aggregate's first and only fact in v1. */
export const ASSESSMENT_ATTEMPT_COMPLETED_AGGREGATE_VERSION = 1 as const;
export const ASSESSMENT_ATTEMPT_COMPLETED_PRODUCER = "kpss-platform-assessment" as const;
/** The foundation outbox CHECK: `pg_column_size(envelope) <= 16384`. */
export const ASSESSMENT_OUTBOX_MAX_ENVELOPE_BYTES = 16384 as const;
/** At most this many questions per attempt (D-W9-6). */
export const ASSESSMENT_ATTEMPT_COMPLETED_MAX_QUESTIONS = 120 as const;
export const ASSESSMENT_ATTEMPT_OUTCOMES = ["CORRECT", "WRONG", "BLANK"] as const;

export const ASSESSMENT_ATTEMPT_COMPLETED_PAYLOAD_FIELDS = [
  "attemptId",
  "userId",
  "preparationId",
  "examVersionId",
  "scoringPolicyId",
  "completedAt",
  "sections",
  "questions",
] as const;
export const ASSESSMENT_ATTEMPT_COMPLETED_SECTION_FIELDS = ["subject", "correct", "wrong", "blank", "net"] as const;
export const ASSESSMENT_ATTEMPT_COMPLETED_QUESTION_FIELDS = ["questionVersionId", "outcome"] as const;

export type AssessmentAttemptOutcomeV1 = (typeof ASSESSMENT_ATTEMPT_OUTCOMES)[number];

export interface AssessmentAttemptCompletedSectionV1 {
  subject: (typeof QUESTION_BANK_SUBJECTS)[number];
  correct: number;
  wrong: number;
  blank: number;
  net: number;
}

export interface AssessmentAttemptCompletedQuestionV1 {
  questionVersionId: string;
  outcome: AssessmentAttemptOutcomeV1;
}

/** The CLOSED v1 payload. */
export interface AssessmentAttemptCompletedV1Payload {
  attemptId: string;
  userId: string;
  preparationId: string;
  examVersionId: string;
  scoringPolicyId: string;
  completedAt: string;
  sections: AssessmentAttemptCompletedSectionV1[];
  questions: AssessmentAttemptCompletedQuestionV1[];
}

/** A concrete `assessment.attempt.completed` v1 event (strict enriched envelope, v1-narrowed). */
export type AssessmentAttemptCompletedV1Event = EnrichedEventEnvelope<AssessmentAttemptCompletedV1Payload> & {
  type: typeof ASSESSMENT_ATTEMPT_COMPLETED_EVENT_TYPE;
  payload: AssessmentAttemptCompletedV1Payload;
  aggregateType: typeof ASSESSMENT_ATTEMPT_COMPLETED_AGGREGATE_TYPE;
  aggregateId: string;
  aggregateVersion: number;
};

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const LINEAGE_RE = /^[A-Za-z0-9_-]{1,64}$/;
const PRODUCER_RE = /^[a-z][a-z0-9-]{0,63}$/;
const V1_VERSION_RE = /^1\.\d+\.\d+$/;
const ISO_DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function hasExactly(v: Record<string, unknown>, fields: readonly string[]): boolean {
  const keys = Object.keys(v);
  return keys.length === fields.length && keys.every((k) => fields.includes(k));
}

function isCount(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= ASSESSMENT_ATTEMPT_COMPLETED_MAX_QUESTIONS;
}

function isIsoDateTime(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = ISO_DATE_TIME_RE.exec(v);
  if (!m) return false;
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number) as [number, number, number, number, number, number];
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
  return day <= dim && hour <= 23 && minute <= 59 && second <= 60;
}

export function isAssessmentAttemptCompletedSection(v: unknown): v is AssessmentAttemptCompletedSectionV1 {
  if (!isRecord(v) || !hasExactly(v, ASSESSMENT_ATTEMPT_COMPLETED_SECTION_FIELDS)) return false;
  if (!(QUESTION_BANK_SUBJECTS as readonly unknown[]).includes(v.subject)) return false;
  if (!isCount(v.correct) || !isCount(v.wrong) || !isCount(v.blank)) return false;
  return isAssessmentNet(v.net) && v.net >= -ASSESSMENT_ATTEMPT_COMPLETED_MAX_QUESTIONS && v.net <= ASSESSMENT_ATTEMPT_COMPLETED_MAX_QUESTIONS;
}

export function isAssessmentAttemptCompletedQuestion(v: unknown): v is AssessmentAttemptCompletedQuestionV1 {
  if (!isRecord(v) || !hasExactly(v, ASSESSMENT_ATTEMPT_COMPLETED_QUESTION_FIELDS)) return false;
  return isQuestionBankLowerUuid(v.questionVersionId) && (ASSESSMENT_ATTEMPT_OUTCOMES as readonly unknown[]).includes(v.outcome);
}

/** True iff `v` is a valid CLOSED v1 payload (schema domain; cross-element rules: {@link hasAssessmentAttemptCompletedTallyIntegrity}). */
export function isAssessmentAttemptCompletedV1Payload(v: unknown): v is AssessmentAttemptCompletedV1Payload {
  if (!isRecord(v) || !hasExactly(v, ASSESSMENT_ATTEMPT_COMPLETED_PAYLOAD_FIELDS)) return false;
  for (const k of ["attemptId", "userId", "preparationId", "examVersionId", "scoringPolicyId"] as const) {
    if (!isQuestionBankLowerUuid(v[k])) return false;
  }
  if (!isIsoDateTime(v.completedAt)) return false;
  const s = v.sections;
  if (!Array.isArray(s) || s.length < 1 || s.length > QUESTION_BANK_SUBJECTS.length || !s.every(isAssessmentAttemptCompletedSection)) return false;
  const q = v.questions;
  return Array.isArray(q) && q.length >= 1 && q.length <= ASSESSMENT_ATTEMPT_COMPLETED_MAX_QUESTIONS && q.every(isAssessmentAttemptCompletedQuestion);
}

/**
 * STRICT validation of a concrete `assessment.attempt.completed` v1 event against the resolved schema domain: a valid
 * M9.2 enriched envelope with a UUID `eventId`, type exactly `assessment.attempt.completed`, version MAJOR 1 (<= 16
 * chars), bounded `traceId` / `producer`, aggregateType `assessment_attempt`, a UUID `aggregateId`,
 * `aggregateVersion` 1 and a valid closed payload. Cross-field rules: {@link hasAssessmentAttemptCompletedAggregateIdentity}
 * and {@link hasAssessmentAttemptCompletedTallyIntegrity}.
 */
export function validateAssessmentAttemptCompletedV1Event(event: unknown): event is AssessmentAttemptCompletedV1Event {
  if (!isEnrichedEventEnvelope<AssessmentAttemptCompletedV1Payload>(event)) return false;
  const e = event as unknown as Record<string, unknown>;
  if (typeof e.eventId !== "string" || !UUID_RE.test(e.eventId)) return false;
  if (e.type !== ASSESSMENT_ATTEMPT_COMPLETED_EVENT_TYPE) return false;
  if (typeof e.version !== "string" || e.version.length > 16 || !V1_VERSION_RE.test(e.version)) return false;
  if (!isIsoDateTime(e.occurredAt)) return false;
  if (typeof e.traceId !== "string" || !LINEAGE_RE.test(e.traceId)) return false;
  if (typeof e.producer !== "string" || !PRODUCER_RE.test(e.producer)) return false;
  if (e.aggregateType !== ASSESSMENT_ATTEMPT_COMPLETED_AGGREGATE_TYPE) return false;
  if (typeof e.aggregateId !== "string" || !UUID_RE.test(e.aggregateId)) return false;
  if (e.aggregateVersion !== ASSESSMENT_ATTEMPT_COMPLETED_AGGREGATE_VERSION) return false;
  return isAssessmentAttemptCompletedV1Payload(e.payload);
}

/** The producer-side cross-field rule: the aggregate is the submitted attempt. */
export function hasAssessmentAttemptCompletedAggregateIdentity(event: AssessmentAttemptCompletedV1Event): boolean {
  return event.aggregateId === event.payload.attemptId;
}

/**
 * The cross-element payload rules: sections unique and strictly ascending in ordinal order of `subject`, each tallying at
 * least one question; question
 * versions unique; Σ section `correct` / `wrong` / `blank` equal the number of CORRECT / WRONG / BLANK questions.
 */
export function hasAssessmentAttemptCompletedTallyIntegrity(payload: AssessmentAttemptCompletedV1Payload): boolean {
  for (let i = 1; i < payload.sections.length; i++) if (!(payload.sections[i - 1]!.subject < payload.sections[i]!.subject)) return false;
  if (payload.sections.some((s) => s.correct + s.wrong + s.blank === 0)) return false; // a section exists only for a subject present
  if (new Set(payload.questions.map((q) => q.questionVersionId)).size !== payload.questions.length) return false;
  const tally = { CORRECT: 0, WRONG: 0, BLANK: 0 };
  for (const q of payload.questions) tally[q.outcome]++;
  const sum = (k: "correct" | "wrong" | "blank") => payload.sections.reduce((n, s) => n + s[k], 0);
  return sum("correct") === tally.CORRECT && sum("wrong") === tally.WRONG && sum("blank") === tally.BLANK;
}
