// AUTO-GENERATED — DO NOT EDIT.
//
// Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
// source in contracts/schema/. Re-run `npm run contracts:generate` after any
// schema change; `npm run contracts:check` fails on drift or orphan output.

/**
 * Whether the item tracks a topic (konu) or a wrong answer (yanlis).
 */
export type SrRefType = 'konu' | 'yanlis';
/**
 * Ladder step in days.
 */
export type SrStep = 1 | 3 | 7 | 14 | 30;
/**
 * aktif = active, kalici = graduated/permanent, donduruldu = frozen.
 */
export type SrItemStatus = 'aktif' | 'kalici' | 'donduruldu';
/**
 * EventEnvelope narrowed to the study.session.completed fact. The envelope MAJOR is pinned to this contract's x-contract.version (1); MINOR/PATCH may still evolve within major 1.
 */
export type StudySessionCompletedEvent = EventEnvelope & {
  type: StudySessionCompletedEventType;
  version: StudySessionCompletedEnvelopeVersion;
  payload: StudySessionCompletedPayload;
};
/**
 * Discriminant literal for this event contract.
 */
export type StudySessionCompletedEventType = 'study.session.completed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type StudySessionCompletedEnvelopeVersion = string;
/**
 * unuttum = forgot, kismen = partial, hatirladim = recalled.
 */
export type SrReviewResult = 'unuttum' | 'kismen' | 'hatirladim';
/**
 * Item status after applying the review (a review never freezes an item).
 */
export type SrStatusAfterReview = 'aktif' | 'kalici';

/**
 * Aggregate root for the KPSS-OS language-neutral contract pipeline (M9.1 / M11 deliverable 1). Code generators (TypeScript / Java / Kotlin / Go) run against a resolved bundle of THIS document; every named contract type comes from the modular schema resources under shared/ events/ commands/ queries/, referenced by canonical absolute $id. This aggregate object is a generation + coverage vehicle only — it is never instantiated at runtime. Every canonical schema resource MUST be reachable from here (contracts/codegen/registry.mjs enforces exact coverage).
 */
export interface KpssNeutralContracts {
  eventEnvelope: EventEnvelope;
  srItem: SrItem;
  studySessionCompletedEvent: StudySessionCompletedEvent;
  submitSrReviewRequest: SubmitSrReviewRequest;
  submitSrReviewResponse: SubmitSrReviewResponse;
  getDueReviewsSummaryRequest: GetDueReviewsSummaryRequest;
  getDueReviewsSummaryResponse: GetDueReviewsSummaryResponse;
}
/**
 * Canonical cross-runtime domain-event envelope (Wave-1 compatibility shape). The generic `version` accepts any MAJOR.MINOR.PATCH; a concrete event contract pins its envelope MAJOR to its own x-contract.version (see events/*.json).
 */
export interface EventEnvelope {
  /**
   * Unique event identifier (UUID) for deduplication and idempotency.
   */
  eventId: string;
  /**
   * Dot-separated event type, e.g. "study.session.completed".
   */
  type: string;
  /**
   * Contract version of this event type, MAJOR.MINOR.PATCH.
   */
  version: string;
  /**
   * When the fact happened (committing transaction time), ISO-8601 UTC.
   */
  occurredAt: string;
  /**
   * Correlation/trace identifier across service hops (single-field, pre-M9.2).
   */
  traceId: string;
  /**
   * Producer service identifier, e.g. "kpss-core".
   */
  producer: string;
  /**
   * Domain payload. The generic slot; concrete event contracts narrow this.
   */
  payload: unknown;
}
export interface SrItem {
  /**
   * RFC 4122 UUID string. Plain identifier only — never a cross-context foreign key.
   */
  id: string;
  /**
   * Verified JWT sub of the owning learner.
   */
  userId: string;
  refType: SrRefType;
  /**
   * Present for refType=konu; null otherwise.
   */
  topicId?: string | null;
  /**
   * Present for refType=yanlis; null otherwise.
   */
  wrongAnswerId?: string | null;
  currentStep: SrStep;
  /**
   * ISO-8601 calendar date, e.g. 2026-09-07.
   */
  nextReviewDate: string;
  status: SrItemStatus;
  /**
   * Number of times the learner lapsed on this item.
   */
  lapseCount: number;
  /**
   * ISO-8601 / RFC 3339 timestamp in UTC, e.g. 2026-09-07T12:00:00.000Z.
   */
  createdAt: string;
}
/**
 * Bounded payload: stable identifiers only (§C9.1). Field shape matches the trigger's jsonb_build_object exactly.
 */
export interface StudySessionCompletedPayload {
  /**
   * The study_sessions row id.
   */
  studySessionId: string;
  /**
   * Owning learner (verified sub).
   */
  userId: string;
  /**
   * Subject the session was logged against (study_sessions.subject_id, NOT NULL).
   */
  subjectId: string;
  /**
   * Topic the session was logged against (study_sessions.topic_id is nullable).
   */
  topicId: string | null;
}
export interface SubmitSrReviewRequest {
  /**
   * The SR item being reviewed.
   */
  srItemId: string;
  result: SrReviewResult;
}
export interface SubmitSrReviewResponse {
  /**
   * RFC 4122 UUID string. Plain identifier only — never a cross-context foreign key.
   */
  srItemId: string;
  /**
   * Ladder step (in days) before this review. 0 for a brand-new item.
   */
  stepBefore: number;
  stepAfter: SrStep;
  statusAfter: SrStatusAfterReview;
  /**
   * ISO-8601 calendar date, e.g. 2026-09-07.
   */
  nextReviewDate: string;
}
/**
 * Query parameters. `today` defaults to the server's current date when omitted.
 */
export interface GetDueReviewsSummaryRequest {
  /**
   * Optional 'as of' date; overrides the server clock for due/overdue bucketing.
   */
  today?: string;
}
export interface GetDueReviewsSummaryResponse {
  /**
   * Number of items due on or before `today`.
   */
  dueTodayCount: number;
  /**
   * Subset of due items whose nextReviewDate is strictly before `today`.
   */
  overdueCount: number;
  /**
   * Total active items considered.
   */
  totalActiveCount: number;
  /**
   * The due items themselves.
   */
  items: SrItem[];
}
