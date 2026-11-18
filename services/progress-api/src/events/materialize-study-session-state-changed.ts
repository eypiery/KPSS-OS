/**
 * @fileoverview The ONE Progress boundary that materializes a `study.session.state.changed` v1 fact (W7-P; contract
 * `contracts/schema/events/study-session-state-changed.v1.json`, WAVE7_EXECUTION_BRIEF §4 W7-C, T4, T19, C4).
 *
 * The FULL study-session row state (incl. `task_id`, `source` as a digest and `created_at`, which the W4-A
 * `study.session.changed` v1 leaves out by design) on the learner's `learner_learning_facts` stream. Every study-session
 * write emits its existing W4-A fact on its existing stream AND this one. Called inside the authoritative transaction
 * AFTER the learning-fact sequence was allocated there.
 */

import {
  STUDY_SESSION_STATE_CHANGED_EVENT_TYPE,
  validateStudySessionStateChangedEvent,
  type StudySessionStateChangedEvent,
  type StudySessionStateChangedPayload,
} from "@kpss/contracts";
import type { StudySessionEventContext } from "./event-write-context.js";
import { buildLearningFactEnvelope, hasLearningFactIdentity, type LearningFactEnvelopeFacts } from "./learning-fact-stream.js";

function declaredPayload(p: StudySessionStateChangedPayload): StudySessionStateChangedPayload {
  if (p.deleted) return { userId: p.userId, studySessionId: p.studySessionId, deleted: true, state: null };
  const s = p.state;
  return {
    userId: p.userId,
    studySessionId: p.studySessionId,
    deleted: false,
    state: {
      date: s.date,
      subjectId: s.subjectId,
      topicId: s.topicId,
      taskId: s.taskId,
      questionCount: s.questionCount,
      correct: s.correct,
      wrong: s.wrong,
      blank: s.blank,
      durationMin: s.durationMin,
      source: s.source === null ? null : { sha256: s.source.sha256, length: s.source.length },
      createdAt: s.createdAt,
    },
  };
}

/** Build + validate the final `study.session.state.changed` v1 fact. Throws if it cannot be made strictly valid. */
export function materializeStudySessionStateChangedV1(
  facts: LearningFactEnvelopeFacts<StudySessionStateChangedPayload>,
  context: StudySessionEventContext,
): StudySessionStateChangedEvent {
  const envelope = buildLearningFactEnvelope(STUDY_SESSION_STATE_CHANGED_EVENT_TYPE, { ...facts, payload: declaredPayload(facts.payload) }, context);
  if (!validateStudySessionStateChangedEvent(envelope) || !hasLearningFactIdentity(envelope)) {
    throw new Error(
      `materializeStudySessionStateChangedV1: fact failed concrete study.session.state.changed v1 validation (studySessionId=${facts.payload.studySessionId})`,
    );
  }
  return envelope;
}
