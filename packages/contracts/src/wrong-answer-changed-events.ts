/**
 * @fileoverview Canonical runtime surface of the W7-C `wrong.answer.changed` v1 fact
 * (`contracts/schema/events/wrong-answer-changed.v1.json`; WAVE7_EXECUTION_BRIEF §4 "W7-C", T4, T19, T22, C10, D-W7-6).
 *
 * The authoritative state of ONE `wrong_answers` row of a learner changed, or the row disappeared. Free text crosses
 * only as digests (`source` nullable, `correctReasoning` NOT NULL, `tags`); `mistakeReason` (VARCHAR(128)) travels
 * inline; `photo_path` is reduced to `hasPhoto`. `difficulty` / `status` are OPEN 0-24 code-point codes (T22).
 * `state` is `null` iff `deleted`. Parity-locked in `src/__tests__/wrong-answer-changed-contract.test.ts` and
 * `neutral-parity.ts`. The producer is W7-P (R2).
 */

import {
  hasLearningExactKeys,
  isLearningFactEnvelope,
  isLearningLegacyCode24,
  isLearningLegacyKey128,
  isLearningLegacySmallint,
  isLearningLegacyTimestamp,
  isLearningRecord,
  isLearningUuid,
  isLearningUuidOrNull,
  isTagsDigest,
  isTextDigest,
  isTextDigestOrNull,
  type LearningFactEvent,
  type LearningLegacyTimestamp,
  type TagsDigest,
  type TextDigest,
} from "./learning-text-digest.js";

export const WRONG_ANSWER_CHANGED_EVENT_TYPE = "wrong.answer.changed" as const;
/** The documented `difficulty` / `status` values (informative only; the wire accepts any 0-24 code-point string). */
export const WRONG_ANSWER_KNOWN_DIFFICULTIES = ["kolay", "orta", "zor"] as const;
export const WRONG_ANSWER_KNOWN_STATUSES = ["acik", "cozuldu", "arsiv"] as const;
/** `mistake_reason` VARCHAR(128). */
export const WRONG_ANSWER_MISTAKE_REASON_MAX_LENGTH = 128 as const;
export const WRONG_ANSWER_CHANGED_PAYLOAD_FIELDS = ["userId", "wrongAnswerId", "deleted", "state"] as const;
export const WRONG_ANSWER_FACT_STATE_FIELDS = [
  "subjectId",
  "topicId",
  "source",
  "difficulty",
  "mistakeReason",
  "correctReasoning",
  "tags",
  "status",
  "consecutiveCorrect",
  "examId",
  "hasPhoto",
  "createdAt",
  "updatedAt",
] as const;

/** The complete state of one `wrong_answers` row (CLOSED). */
export interface WrongAnswerFactState {
  subjectId: string;
  topicId: string;
  source: TextDigest | null;
  difficulty: string;
  mistakeReason: string;
  correctReasoning: TextDigest;
  tags: TagsDigest;
  status: string;
  consecutiveCorrect: number;
  examId: string | null;
  hasPhoto: boolean;
  createdAt: LearningLegacyTimestamp;
  updatedAt: LearningLegacyTimestamp;
}

interface WrongAnswerChangedPayloadBase {
  userId: string;
  wrongAnswerId: string;
}

export type WrongAnswerChangedPayload =
  | (WrongAnswerChangedPayloadBase & { deleted: false; state: WrongAnswerFactState })
  | (WrongAnswerChangedPayloadBase & { deleted: true; state: null });

export type WrongAnswerChangedEvent = LearningFactEvent<typeof WRONG_ANSWER_CHANGED_EVENT_TYPE, WrongAnswerChangedPayload>;

export function isWrongAnswerFactState(v: unknown): v is WrongAnswerFactState {
  return (
    isLearningRecord(v) &&
    hasLearningExactKeys(v, WRONG_ANSWER_FACT_STATE_FIELDS) &&
    isLearningLegacyKey128(v.subjectId) &&
    isLearningLegacyKey128(v.topicId) &&
    isTextDigestOrNull(v.source) &&
    isLearningLegacyCode24(v.difficulty) &&
    isLearningLegacyKey128(v.mistakeReason) &&
    isTextDigest(v.correctReasoning) &&
    isTagsDigest(v.tags) &&
    isLearningLegacyCode24(v.status) &&
    isLearningLegacySmallint(v.consecutiveCorrect) &&
    isLearningUuidOrNull(v.examId) &&
    typeof v.hasPhoto === "boolean" &&
    isLearningLegacyTimestamp(v.createdAt) &&
    isLearningLegacyTimestamp(v.updatedAt)
  );
}

export function isWrongAnswerChangedPayload(v: unknown): v is WrongAnswerChangedPayload {
  if (!isLearningRecord(v) || !hasLearningExactKeys(v, WRONG_ANSWER_CHANGED_PAYLOAD_FIELDS)) return false;
  if (!isLearningUuid(v.userId) || !isLearningUuid(v.wrongAnswerId)) return false;
  if (v.deleted === true) return v.state === null;
  return v.deleted === false && isWrongAnswerFactState(v.state);
}

/** STRICT validation of a concrete `wrong.answer.changed` v1 event (strict enriched envelope + closed payload). */
export function validateWrongAnswerChangedEvent(event: unknown): event is WrongAnswerChangedEvent {
  return isLearningFactEnvelope(event, WRONG_ANSWER_CHANGED_EVENT_TYPE) && isWrongAnswerChangedPayload(event.payload);
}
