/**
 * @fileoverview Provider-neutral event envelope and event publishing contracts.
 */

export interface EventEnvelope<T = unknown> {
  /** Unique event identifier (UUID v4) for deduplication and idempotency */
  eventId: string;
  /** Dot-separated event type, e.g. "game.session.completed" */
  type: string;
  /** Schema version, e.g. "1.0.0" */
  version: string;
  /** ISO 8601 UTC timestamp of when the event occurred */
  occurredAt: string;
  /** Correlation/trace identifier across service hops */
  traceId: string;
  /** Producer service identifier, e.g. "kpss-game-api" */
  producer: string;
  /** Domain payload */
  payload: T;
}

export const EVENT_TYPES = {
  // Game events
  GAME_SESSION_STARTED: "game.session.started",
  GAME_SESSION_COMPLETED: "game.session.completed",
  GAME_ANSWER_RECORDED: "game.answer.recorded",
  GAME_ACHIEVEMENT_UNLOCKED: "game.achievement.unlocked",

  // Core study events
  STUDY_TOPIC_COMPLETED: "study.topic.completed",
  STUDY_SESSION_LOGGED: "study.session.logged",
  STUDY_EXAM_SUBMITTED: "study.exam.submitted",
  STUDY_WRONG_ANSWER_LOGGED: "study.wrong_answer.logged",

  // Social events
  SOCIAL_POST_CREATED: "social.post.created",
  SOCIAL_COMMENT_CREATED: "social.comment.created",
  SOCIAL_FOLLOW_ESTABLISHED: "social.follow.established",

  // AI events
  AI_JOB_COMPLETED: "ai.job.completed",
  AI_JOB_FAILED: "ai.job.failed",
} as const;

export type EventType = (typeof EVENT_TYPES)[keyof typeof EVENT_TYPES] | string;

export interface EventPublisher {
  publish<T>(event: EventEnvelope<T>): Promise<void>;
  publishBatch<T>(events: EventEnvelope<T>[]): Promise<void>;
}

/**
 * Validates the core required fields of an EventEnvelope.
 */
export function validateEventEnvelope<T = unknown>(
  event: unknown
): event is EventEnvelope<T> {
  if (typeof event !== "object" || event === null) return false;
  const e = event as Partial<EventEnvelope<T>>;

  if (typeof e.eventId !== "string" || e.eventId.trim().length === 0) return false;
  if (typeof e.type !== "string" || e.type.trim().length === 0) return false;
  if (typeof e.version !== "string" || !/^\d+\.\d+\.\d+$/.test(e.version)) return false;
  if (typeof e.occurredAt !== "string" || Number.isNaN(Date.parse(e.occurredAt))) return false;
  if (typeof e.traceId !== "string" || e.traceId.trim().length === 0) return false;
  if (typeof e.producer !== "string" || e.producer.trim().length === 0) return false;
  if (e.payload === undefined) return false;

  return true;
}

/**
 * Factory helper for creating valid EventEnvelope objects.
 */
export function createEventEnvelope<T>(params: {
  eventId: string;
  type: EventType;
  version?: string;
  occurredAt?: string;
  traceId: string;
  producer: string;
  payload: T;
}): EventEnvelope<T> {
  return {
    eventId: params.eventId,
    type: params.type,
    version: params.version ?? "1.0.0",
    occurredAt: params.occurredAt ?? new Date().toISOString(),
    traceId: params.traceId,
    producer: params.producer,
    payload: params.payload,
  };
}
