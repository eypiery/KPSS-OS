/**
 * @fileoverview The ONE Progress boundary that materializes a `wrong.answer.changed` v1 fact (W7-P; contract
 * `contracts/schema/events/wrong-answer-changed.v1.json`, WAVE7_EXECUTION_BRIEF §4 W7-C, T4, T19, C10).
 *
 * Called inside the authoritative `wrong_answers` write transaction, AFTER the learner's learning-fact sequence was
 * allocated in that same transaction. Free text crosses only as digests (T19), `photo_path` only as `hasPhoto`. Copies
 * only the declared fields, builds the strict envelope and validates it; a failure rolls the legacy write back (a
 * producer bug, never legacy data).
 */

import {
  WRONG_ANSWER_CHANGED_EVENT_TYPE,
  validateWrongAnswerChangedEvent,
  type WrongAnswerChangedEvent,
  type WrongAnswerChangedPayload,
} from "@kpss/contracts";
import type { StudySessionEventContext } from "./event-write-context.js";
import { buildLearningFactEnvelope, hasLearningFactIdentity, type LearningFactEnvelopeFacts } from "./learning-fact-stream.js";

function declaredPayload(p: WrongAnswerChangedPayload): WrongAnswerChangedPayload {
  if (p.deleted) return { userId: p.userId, wrongAnswerId: p.wrongAnswerId, deleted: true, state: null };
  const s = p.state;
  return {
    userId: p.userId,
    wrongAnswerId: p.wrongAnswerId,
    deleted: false,
    state: {
      subjectId: s.subjectId,
      topicId: s.topicId,
      source: s.source === null ? null : { sha256: s.source.sha256, length: s.source.length },
      difficulty: s.difficulty,
      mistakeReason: s.mistakeReason,
      correctReasoning: { sha256: s.correctReasoning.sha256, length: s.correctReasoning.length },
      tags: { sha256: s.tags.sha256, count: s.tags.count },
      status: s.status,
      consecutiveCorrect: s.consecutiveCorrect,
      examId: s.examId,
      hasPhoto: s.hasPhoto,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    },
  };
}

/** Build + validate the final `wrong.answer.changed` v1 fact. Throws if it cannot be made strictly valid. */
export function materializeWrongAnswerChangedV1(
  facts: LearningFactEnvelopeFacts<WrongAnswerChangedPayload>,
  context: StudySessionEventContext,
): WrongAnswerChangedEvent {
  const envelope = buildLearningFactEnvelope(WRONG_ANSWER_CHANGED_EVENT_TYPE, { ...facts, payload: declaredPayload(facts.payload) }, context);
  if (!validateWrongAnswerChangedEvent(envelope) || !hasLearningFactIdentity(envelope)) {
    throw new Error(`materializeWrongAnswerChangedV1: fact failed concrete wrong.answer.changed v1 validation (wrongAnswerId=${facts.payload.wrongAnswerId})`);
  }
  return envelope;
}
