/**
 * @fileoverview Canonical runtime surface of the W7-C `topic.progress.changed` v1 fact
 * (`contracts/schema/events/topic-progress-changed.v1.json`; WAVE7_EXECUTION_BRIEF §4 "W7-C", T4, T19, T20, T22, C7, C32).
 *
 * The authoritative state of ONE `user_topic_progress` row of a learner changed (completion or mastery), or the row
 * disappeared. Rides the one per-learner `learner_learning_facts` stream. `cause` (closed, producer-defined) drives the
 * T20 formula check; `masteryComponents` is the digest of PostgreSQL's `mastery_components::text` rendering (C32), never
 * raw JSON. Legacy has no completion timestamp, so none is carried. `state` is `null` iff `deleted`.
 *
 * The neutral JSON Schema is the source of truth; this surface is parity-locked to the RESOLVED schema in
 * `src/__tests__/topic-progress-changed-contract.test.ts` and at compile time in `neutral-parity.ts`. The producer is
 * W7-P (R2).
 */

import {
  hasLearningExactKeys,
  isLearningFactEnvelope,
  isLearningLegacyKey128,
  isLearningLegacySmallint,
  isLearningLegacyTimestamp,
  isLearningLegacyTimestampOrNull,
  isLearningRecord,
  isLearningUuid,
  isTextDigestOrNull,
  type LearningFactEvent,
  type LearningLegacyTimestamp,
  type TextDigest,
} from "./learning-text-digest.js";

export const TOPIC_PROGRESS_CHANGED_EVENT_TYPE = "topic.progress.changed" as const;
/** The closed producer-defined write paths (schema `TopicProgressChangedCause`). */
export const TOPIC_PROGRESS_CHANGED_CAUSES = ["topic_completed", "mastery_updated", "cron_mastery", "import_backup"] as const;
export type TopicProgressChangedCause = (typeof TOPIC_PROGRESS_CHANGED_CAUSES)[number];
/** The declared (and only permitted) payload keys, in schema order. */
export const TOPIC_PROGRESS_CHANGED_PAYLOAD_FIELDS = ["userId", "topicKey", "deleted", "cause", "state"] as const;
/** The declared (and only permitted) state keys, in schema order. */
export const TOPIC_PROGRESS_FACT_STATE_FIELDS = [
  "isCompleted",
  "masteryScore",
  "masteryComponents",
  "masteryCalculatedAt",
  "createdAt",
  "updatedAt",
] as const;

/** The complete state of one `user_topic_progress` row (CLOSED). */
export interface TopicProgressFactState {
  isCompleted: boolean;
  masteryScore: number;
  masteryComponents: TextDigest | null;
  masteryCalculatedAt: LearningLegacyTimestamp | null;
  createdAt: LearningLegacyTimestamp;
  updatedAt: LearningLegacyTimestamp;
}

interface TopicProgressChangedPayloadBase {
  userId: string;
  topicKey: string;
  cause: TopicProgressChangedCause;
}

/** The CLOSED payload: a live state, or `state: null` for a removed row. */
export type TopicProgressChangedPayload =
  | (TopicProgressChangedPayloadBase & { deleted: false; state: TopicProgressFactState })
  | (TopicProgressChangedPayloadBase & { deleted: true; state: null });

export type TopicProgressChangedEvent = LearningFactEvent<typeof TOPIC_PROGRESS_CHANGED_EVENT_TYPE, TopicProgressChangedPayload>;

export function isTopicProgressFactState(v: unknown): v is TopicProgressFactState {
  return (
    isLearningRecord(v) &&
    hasLearningExactKeys(v, TOPIC_PROGRESS_FACT_STATE_FIELDS) &&
    typeof v.isCompleted === "boolean" &&
    isLearningLegacySmallint(v.masteryScore) &&
    isTextDigestOrNull(v.masteryComponents) &&
    isLearningLegacyTimestampOrNull(v.masteryCalculatedAt) &&
    isLearningLegacyTimestamp(v.createdAt) &&
    isLearningLegacyTimestamp(v.updatedAt)
  );
}

export function isTopicProgressChangedPayload(v: unknown): v is TopicProgressChangedPayload {
  if (!isLearningRecord(v) || !hasLearningExactKeys(v, TOPIC_PROGRESS_CHANGED_PAYLOAD_FIELDS)) return false;
  if (!isLearningUuid(v.userId) || !isLearningLegacyKey128(v.topicKey)) return false;
  if (!(TOPIC_PROGRESS_CHANGED_CAUSES as readonly unknown[]).includes(v.cause)) return false;
  if (v.deleted === true) return v.state === null;
  return v.deleted === false && isTopicProgressFactState(v.state);
}

/**
 * STRICT validation of a concrete `topic.progress.changed` v1 event against the resolved schema domain (strict
 * enriched envelope + closed payload). The cross-field rule `aggregateId === payload.userId` is
 * `hasLearningFactAggregateIdentity` (JSON Schema cannot express it).
 */
export function validateTopicProgressChangedEvent(event: unknown): event is TopicProgressChangedEvent {
  return isLearningFactEnvelope(event, TOPIC_PROGRESS_CHANGED_EVENT_TYPE) && isTopicProgressChangedPayload(event.payload);
}
