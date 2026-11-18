/**
 * @fileoverview The ONE Progress boundary that materializes a `topic.progress.changed` v1 fact (W7-P; contract
 * `contracts/schema/events/topic-progress-changed.v1.json`, WAVE7_EXECUTION_BRIEF §4 W7-C, T4, T19, T20).
 *
 * Called inside the authoritative `user_topic_progress` write transaction, AFTER the learner's learning-fact sequence
 * was allocated in that same transaction. Copies only the declared fields, builds the strict enriched envelope on the
 * `learner_learning_facts` stream and validates it (concrete v1 + `aggregateId === payload.userId`). A failure here is a
 * producer bug, never legacy data (the state comes from the one T22 projection, `domain/learning-legacy-values.ts`): the
 * write then rolls back with the allocation and every outbox row.
 */

import {
  TOPIC_PROGRESS_CHANGED_EVENT_TYPE,
  validateTopicProgressChangedEvent,
  type TopicProgressChangedEvent,
  type TopicProgressChangedPayload,
} from "@kpss/contracts";
import type { StudySessionEventContext } from "./event-write-context.js";
import { buildLearningFactEnvelope, hasLearningFactIdentity, type LearningFactEnvelopeFacts } from "./learning-fact-stream.js";

function declaredPayload(p: TopicProgressChangedPayload): TopicProgressChangedPayload {
  if (p.deleted) return { userId: p.userId, topicKey: p.topicKey, deleted: true, cause: p.cause, state: null };
  const s = p.state;
  return {
    userId: p.userId,
    topicKey: p.topicKey,
    deleted: false,
    cause: p.cause,
    state: {
      isCompleted: s.isCompleted,
      masteryScore: s.masteryScore,
      masteryComponents: s.masteryComponents === null ? null : { sha256: s.masteryComponents.sha256, length: s.masteryComponents.length },
      masteryCalculatedAt: s.masteryCalculatedAt,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    },
  };
}

/** Build + validate the final `topic.progress.changed` v1 fact. Throws if it cannot be made strictly valid. */
export function materializeTopicProgressChangedV1(
  facts: LearningFactEnvelopeFacts<TopicProgressChangedPayload>,
  context: StudySessionEventContext,
): TopicProgressChangedEvent {
  const envelope = buildLearningFactEnvelope(TOPIC_PROGRESS_CHANGED_EVENT_TYPE, { ...facts, payload: declaredPayload(facts.payload) }, context);
  if (!validateTopicProgressChangedEvent(envelope) || !hasLearningFactIdentity(envelope)) {
    throw new Error(`materializeTopicProgressChangedV1: fact failed concrete topic.progress.changed v1 validation (cause=${facts.payload.cause})`);
  }
  return envelope;
}
