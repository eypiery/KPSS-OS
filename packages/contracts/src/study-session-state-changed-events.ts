/**
 * @fileoverview Canonical runtime surface of the W7-C `study.session.state.changed` v1 fact
 * (`contracts/schema/events/study-session-state-changed.v1.json`; WAVE7_EXECUTION_BRIEF §4 "W7-C", T4, T19, T22, C4).
 *
 * The full-row state of ONE `study_sessions` row of a learner changed, or the row disappeared. Unlike
 * `study.session.changed` v1 (which stays untouched for read-api), it carries `taskId`, `source` (digest) and
 * `createdAt`, so the Spring mirror reproduces the legacy row and `LegacyMasteryRecompute` ordering. `state` is `null`
 * iff `deleted`. Parity-locked in `src/__tests__/study-session-state-changed-contract.test.ts` and `neutral-parity.ts`.
 * The producer is W7-P (R2).
 */

import {
  hasLearningExactKeys,
  isLearningFactEnvelope,
  isLearningLegacyDate,
  isLearningLegacyKey128,
  isLearningLegacySmallint,
  isLearningLegacySmallintOrNull,
  isLearningLegacyTimestamp,
  isLearningRecord,
  isLearningUuid,
  isLearningUuidOrNull,
  isTextDigestOrNull,
  type LearningFactEvent,
  type LearningLegacyDate,
  type LearningLegacyTimestamp,
  type TextDigest,
} from "./learning-text-digest.js";

export const STUDY_SESSION_STATE_CHANGED_EVENT_TYPE = "study.session.state.changed" as const;
export const STUDY_SESSION_STATE_CHANGED_PAYLOAD_FIELDS = ["userId", "studySessionId", "deleted", "state"] as const;
export const STUDY_SESSION_FACT_STATE_FIELDS = [
  "date",
  "subjectId",
  "topicId",
  "taskId",
  "questionCount",
  "correct",
  "wrong",
  "blank",
  "durationMin",
  "source",
  "createdAt",
] as const;

/** The complete state of one `study_sessions` row (CLOSED). */
export interface StudySessionFactState {
  date: LearningLegacyDate;
  subjectId: string;
  topicId: string;
  taskId: string | null;
  questionCount: number;
  correct: number;
  wrong: number;
  blank: number;
  durationMin: number | null;
  source: TextDigest | null;
  createdAt: LearningLegacyTimestamp;
}

interface StudySessionStateChangedPayloadBase {
  userId: string;
  studySessionId: string;
}

export type StudySessionStateChangedPayload =
  | (StudySessionStateChangedPayloadBase & { deleted: false; state: StudySessionFactState })
  | (StudySessionStateChangedPayloadBase & { deleted: true; state: null });

export type StudySessionStateChangedEvent = LearningFactEvent<typeof STUDY_SESSION_STATE_CHANGED_EVENT_TYPE, StudySessionStateChangedPayload>;

export function isStudySessionFactState(v: unknown): v is StudySessionFactState {
  return (
    isLearningRecord(v) &&
    hasLearningExactKeys(v, STUDY_SESSION_FACT_STATE_FIELDS) &&
    isLearningLegacyDate(v.date) &&
    isLearningLegacyKey128(v.subjectId) &&
    isLearningLegacyKey128(v.topicId) &&
    isLearningUuidOrNull(v.taskId) &&
    isLearningLegacySmallint(v.questionCount) &&
    isLearningLegacySmallint(v.correct) &&
    isLearningLegacySmallint(v.wrong) &&
    isLearningLegacySmallint(v.blank) &&
    isLearningLegacySmallintOrNull(v.durationMin) &&
    isTextDigestOrNull(v.source) &&
    isLearningLegacyTimestamp(v.createdAt)
  );
}

export function isStudySessionStateChangedPayload(v: unknown): v is StudySessionStateChangedPayload {
  if (!isLearningRecord(v) || !hasLearningExactKeys(v, STUDY_SESSION_STATE_CHANGED_PAYLOAD_FIELDS)) return false;
  if (!isLearningUuid(v.userId) || !isLearningUuid(v.studySessionId)) return false;
  if (v.deleted === true) return v.state === null;
  return v.deleted === false && isStudySessionFactState(v.state);
}

/** STRICT validation of a concrete `study.session.state.changed` v1 event (strict enriched envelope + closed payload). */
export function validateStudySessionStateChangedEvent(event: unknown): event is StudySessionStateChangedEvent {
  return isLearningFactEnvelope(event, STUDY_SESSION_STATE_CHANGED_EVENT_TYPE) && isStudySessionStateChangedPayload(event.payload);
}
