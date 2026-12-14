/**
 * @fileoverview Canonical runtime surface of the W9-C `assessment.v1` shared contract — the Spring Assessment LEARNER
 * views and attempt request bodies (`contracts/schema/shared/assessment.v1.json`; WAVE9_EXECUTION_BRIEF §2 T6, T9, T10,
 * D-W9-6, D-W9-7, D-W9-8, §4 "W9-C").
 *
 * Every object is CLOSED and obeys the existing learner key ban verbatim (`QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY`):
 * counts are `rightCount` / `wrongCount` / `blankCount` / `net`; the learner's own selections are `responses` (an
 * `answers` key would trip the ban); no view carries the answer key, a rubric, a rationale, a per-question outcome or a
 * scoring-policy field — not even after submit.
 *
 *  - schema-domain predicates: {@link isLearnerAttemptView}, {@link isLearnerResultView}, {@link isHistoricalResultView},
 *    {@link isStartAttemptRequest}, {@link isRecordAnswerRequest};
 *  - the cross-element rules JSON Schema does not express: {@link hasLearnerAttemptViewIntegrity},
 *    {@link hasLearnerResultViewIntegrity}, {@link hasHistoricalResultViewIntegrity}, {@link hasStartAttemptRequestIntegrity}.
 * Parity-locked in `src/__tests__/assessment-attempt.test.ts` and `neutral-parity.ts`.
 */

import { isAssessmentIsoDate, isAssessmentNet, isAssessmentUtcTimestamp } from "./assessment-exam-changed-events.js";
import { QUESTION_BANK_SUBJECTS, isQuestionBankLowerUuid } from "./question-bank-contracts.js";
import { isAttemptServingQuestionSnapshot, type AttemptServingQuestionSnapshot } from "./question-delivery.js";

export const ASSESSMENT_LEARNER_VIEWS_CONTRACT_NAME = "assessment.learnerViews" as const;
/** At most this many questions in one attempt (D-W9-6: Σ questionCount of the KPSS v1 ExamVersion). */
export const ASSESSMENT_ATTEMPT_MAX_QUESTIONS = 120 as const;
/** At most one section per Question Bank subject wire value. */
export const ASSESSMENT_MAX_SUBJECT_SECTIONS = QUESTION_BANK_SUBJECTS.length;
/** At most this many sections in a stored result (the legacy per-exam subject bound). */
export const ASSESSMENT_HISTORICAL_MAX_SECTIONS = 64 as const;

export const ASSESSMENT_ATTEMPT_STATUSES = ["STARTED", "SUBMITTED"] as const;
export const ASSESSMENT_RESULT_ORIGINS = ["SPRING_ATTEMPT", "MIGRATION_BASELINE"] as const;
export const ASSESSMENT_SECTION_MAPPING_STATUSES = ["MAPPED", "UNMAPPED", "NOT_APPLICABLE"] as const;

export const LEARNER_ATTEMPT_QUESTION_FIELDS = ["position", "snapshot"] as const;
export const LEARNER_ATTEMPT_RESPONSE_FIELDS = ["questionVersionId", "selectedOptionId"] as const;
export const LEARNER_ATTEMPT_VIEW_FIELDS = ["attemptId", "status", "questions", "responses"] as const;
export const LEARNER_RESULT_SECTION_FIELDS = ["subject", "rightCount", "wrongCount", "blankCount", "net"] as const;
export const LEARNER_RESULT_VIEW_FIELDS = ["attemptId", "submittedAt", "sections"] as const;
export const HISTORICAL_RESULT_SECTION_FIELDS = ["sectionKey", "curriculumSubjectId", "mappingStatus", "rightCount", "wrongCount", "blankCount", "net"] as const;
export const HISTORICAL_RESULT_VIEW_FIELDS = ["id", "origin", "resultDate", "name", "publisher", "type", "totalQuestions", "sections"] as const;
export const START_ATTEMPT_REQUEST_FIELDS = ["questionVersionIds"] as const;
export const RECORD_ANSWER_REQUEST_FIELDS = ["selectedOptionId"] as const;

export type AssessmentAttemptStatusV1 = (typeof ASSESSMENT_ATTEMPT_STATUSES)[number];
export type AssessmentResultOriginV1 = (typeof ASSESSMENT_RESULT_ORIGINS)[number];
export type AssessmentSectionMappingStatusV1 = (typeof ASSESSMENT_SECTION_MAPPING_STATUSES)[number];
export type AssessmentQuestionSubject = (typeof QUESTION_BANK_SUBJECTS)[number];

export interface AssessmentLearnerAttemptQuestion {
  position: number;
  snapshot: AttemptServingQuestionSnapshot;
}

export interface AssessmentLearnerAttemptResponse {
  questionVersionId: string;
  selectedOptionId: string | null;
}

export interface AssessmentLearnerAttemptView {
  attemptId: string;
  status: AssessmentAttemptStatusV1;
  questions: AssessmentLearnerAttemptQuestion[];
  responses: AssessmentLearnerAttemptResponse[];
}

export interface AssessmentLearnerResultSection {
  subject: AssessmentQuestionSubject;
  rightCount: number;
  wrongCount: number;
  blankCount: number;
  net: number;
}

export interface AssessmentLearnerResultView {
  attemptId: string;
  submittedAt: string;
  sections: AssessmentLearnerResultSection[];
}

export interface AssessmentHistoricalResultSection {
  sectionKey: string;
  curriculumSubjectId: string | null;
  mappingStatus: AssessmentSectionMappingStatusV1;
  rightCount: number;
  wrongCount: number;
  blankCount: number;
  net: number;
}

export interface AssessmentHistoricalResultView {
  id: string;
  origin: AssessmentResultOriginV1;
  resultDate: string;
  name: string;
  publisher: string | null;
  type: string | null;
  totalQuestions: number;
  sections: AssessmentHistoricalResultSection[];
}

export interface AssessmentStartAttemptRequest {
  questionVersionIds: string[];
}

export interface AssessmentRecordAnswerRequest {
  selectedOptionId: string | null;
}

type Check = (v: unknown) => boolean;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function closed<K extends string>(fields: readonly K[], checks: Record<K, Check>): (v: unknown) => boolean {
  return (v: unknown): boolean => {
    if (!isRecord(v)) return false;
    const keys = Object.keys(v);
    if (keys.length !== fields.length || keys.some((k) => !(fields as readonly string[]).includes(k))) return false;
    return fields.every((f) => checks[f](v[f]));
  };
}

const intIn = (min: number, max: number): Check => (v) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const oneOf = (values: readonly string[]): Check => (v) => typeof v === "string" && values.includes(v);
const arrayOf = (check: Check, min: number, max: number): Check => (v) => Array.isArray(v) && v.length >= min && v.length <= max && v.every(check);
const isLowerUuidOrNull: Check = (v) => v === null || isQuestionBankLowerUuid(v);
const isStringOrNull: Check = (v) => v === null || typeof v === "string";
const codePoints = (s: string): number => [...s].length;
const isAttemptNet: Check = (v) => isAssessmentNet(v) && (v as number) >= -ASSESSMENT_ATTEMPT_MAX_QUESTIONS && (v as number) <= ASSESSMENT_ATTEMPT_MAX_QUESTIONS;
/** Ordinal UTF-16 code-unit order (JS `<` / default `sort()` = Java `String.compareTo`). */
const ordinalLess = (a: string, b: string): boolean => a < b;

export const isLearnerAttemptQuestion = closed(LEARNER_ATTEMPT_QUESTION_FIELDS, {
  position: intIn(1, ASSESSMENT_ATTEMPT_MAX_QUESTIONS),
  snapshot: isAttemptServingQuestionSnapshot,
}) as (v: unknown) => v is AssessmentLearnerAttemptQuestion;

export const isLearnerAttemptResponse = closed(LEARNER_ATTEMPT_RESPONSE_FIELDS, {
  questionVersionId: isQuestionBankLowerUuid,
  selectedOptionId: isLowerUuidOrNull,
}) as (v: unknown) => v is AssessmentLearnerAttemptResponse;

export const isLearnerAttemptView = closed(LEARNER_ATTEMPT_VIEW_FIELDS, {
  attemptId: isQuestionBankLowerUuid,
  status: oneOf(ASSESSMENT_ATTEMPT_STATUSES),
  questions: arrayOf(isLearnerAttemptQuestion, 1, ASSESSMENT_ATTEMPT_MAX_QUESTIONS),
  responses: arrayOf(isLearnerAttemptResponse, 0, ASSESSMENT_ATTEMPT_MAX_QUESTIONS),
}) as (v: unknown) => v is AssessmentLearnerAttemptView;

export const isLearnerResultSection = closed(LEARNER_RESULT_SECTION_FIELDS, {
  subject: oneOf(QUESTION_BANK_SUBJECTS),
  rightCount: intIn(0, ASSESSMENT_ATTEMPT_MAX_QUESTIONS),
  wrongCount: intIn(0, ASSESSMENT_ATTEMPT_MAX_QUESTIONS),
  blankCount: intIn(0, ASSESSMENT_ATTEMPT_MAX_QUESTIONS),
  net: isAttemptNet,
}) as (v: unknown) => v is AssessmentLearnerResultSection;

export const isLearnerResultView = closed(LEARNER_RESULT_VIEW_FIELDS, {
  attemptId: isQuestionBankLowerUuid,
  submittedAt: isAssessmentUtcTimestamp,
  sections: arrayOf(isLearnerResultSection, 1, ASSESSMENT_MAX_SUBJECT_SECTIONS),
}) as (v: unknown) => v is AssessmentLearnerResultView;

export const isHistoricalResultSection = closed(HISTORICAL_RESULT_SECTION_FIELDS, {
  sectionKey: (v) => typeof v === "string" && codePoints(v) >= 1 && codePoints(v) <= 128,
  curriculumSubjectId: isLowerUuidOrNull,
  mappingStatus: oneOf(ASSESSMENT_SECTION_MAPPING_STATUSES),
  rightCount: intIn(0, 32767),
  wrongCount: intIn(0, 32767),
  blankCount: intIn(0, 32767),
  net: isAssessmentNet,
}) as (v: unknown) => v is AssessmentHistoricalResultSection;

export const isHistoricalResultView = closed(HISTORICAL_RESULT_VIEW_FIELDS, {
  id: isQuestionBankLowerUuid,
  origin: oneOf(ASSESSMENT_RESULT_ORIGINS),
  resultDate: isAssessmentIsoDate,
  name: (v) => typeof v === "string",
  publisher: isStringOrNull,
  type: (v) => v === null || (typeof v === "string" && codePoints(v) <= 32),
  totalQuestions: intIn(1, 32767),
  sections: arrayOf(isHistoricalResultSection, 0, ASSESSMENT_HISTORICAL_MAX_SECTIONS),
}) as (v: unknown) => v is AssessmentHistoricalResultView;

/** True iff `v` is a valid CLOSED start request (1..120 lowercase uuids; uniqueness is {@link hasStartAttemptRequestIntegrity}). */
export const isStartAttemptRequest = closed(START_ATTEMPT_REQUEST_FIELDS, {
  questionVersionIds: arrayOf(isQuestionBankLowerUuid, 1, ASSESSMENT_ATTEMPT_MAX_QUESTIONS),
}) as (v: unknown) => v is AssessmentStartAttemptRequest;

export const isRecordAnswerRequest = closed(RECORD_ANSWER_REQUEST_FIELDS, {
  selectedOptionId: isLowerUuidOrNull,
}) as (v: unknown) => v is AssessmentRecordAnswerRequest;

/** The start request names every question version once (schema `uniqueItems`). */
export function hasStartAttemptRequestIntegrity(request: AssessmentStartAttemptRequest): boolean {
  return new Set(request.questionVersionIds).size === request.questionVersionIds.length;
}

/**
 * The attempt view's cross-element rules: positions are exactly 1..n in order; question versions are unique; at most one
 * response per question, every response names a question of the attempt, responses follow question order, and a
 * non-null selection is one of that question's option ids.
 */
export function hasLearnerAttemptViewIntegrity(view: AssessmentLearnerAttemptView): boolean {
  const optionsByQuestion = new Map<string, { position: number; options: Set<string> }>();
  for (let i = 0; i < view.questions.length; i++) {
    const q = view.questions[i]!;
    if (q.position !== i + 1) return false;
    if (optionsByQuestion.has(q.snapshot.questionVersionId)) return false;
    optionsByQuestion.set(q.snapshot.questionVersionId, { position: q.position, options: new Set(q.snapshot.options.map((o) => o.id)) });
  }
  let lastPosition = 0;
  for (const r of view.responses) {
    const q = optionsByQuestion.get(r.questionVersionId);
    if (!q || q.position <= lastPosition) return false;
    lastPosition = q.position;
    if (r.selectedOptionId !== null && !q.options.has(r.selectedOptionId)) return false;
  }
  return true;
}

/** One section per subject present (each tallies at least one question), strictly ascending in ordinal order. */
export function hasLearnerResultViewIntegrity(view: AssessmentLearnerResultView): boolean {
  for (let i = 1; i < view.sections.length; i++) if (!ordinalLess(view.sections[i - 1]!.subject, view.sections[i]!.subject)) return false;
  return view.sections.every((s) => s.rightCount + s.wrongCount + s.blankCount >= 1);
}

/**
 * Sections are unique and strictly ascending by `sectionKey` (ordinal); `MAPPED` iff a curriculum subject id is set;
 * a Spring attempt result has only `NOT_APPLICABLE` sections and no legacy type; a migrated baseline has a legacy type
 * and no `NOT_APPLICABLE` section.
 */
export function hasHistoricalResultViewIntegrity(view: AssessmentHistoricalResultView): boolean {
  for (let i = 1; i < view.sections.length; i++) if (!ordinalLess(view.sections[i - 1]!.sectionKey, view.sections[i]!.sectionKey)) return false;
  for (const s of view.sections) {
    if ((s.mappingStatus === "MAPPED") !== (s.curriculumSubjectId !== null)) return false;
    if ((s.mappingStatus === "NOT_APPLICABLE") !== (view.origin === "SPRING_ATTEMPT")) return false;
  }
  return (view.type === null) === (view.origin === "SPRING_ATTEMPT");
}
