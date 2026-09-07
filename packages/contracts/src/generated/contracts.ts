// AUTO-GENERATED — DO NOT EDIT.
//
// Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
// source in contracts/schema/. Re-run `npm run contracts:generate` after any
// schema change; `npm run contracts:check` fails on drift or orphan output.

/**
 * The §C9 canonical envelope as emitted by a NEW producer (M9.2 target). Adds the always-present M9.2 lineage + aggregate identity on top of EventEnvelope. `aggregateVersion` stays optional — present only for a genuinely ordered stream (§C10). `causationId` is a required key but may be null (a genuine root).
 */
export type EnrichedEventEnvelope = EventEnvelope & {
  /**
   * Required for a new producer — the root logical operation (§C9 / §O10).
   */
  correlationId: string;
  /**
   * Required key for a new producer; `null` only at a genuine root.
   */
  causationId: string | null;
  /**
   * Required for a new producer (§C9 aggregate_type).
   */
  aggregateType: string;
  /**
   * Required for a new producer (§C9 aggregate_id).
   */
  aggregateId: string;
};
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
  enrichedEventEnvelope: EnrichedEventEnvelope;
  srItem: SrItem;
  studySessionCompletedEvent: StudySessionCompletedEvent;
  submitSrReviewRequest: SubmitSrReviewRequest;
  submitSrReviewResponse: SubmitSrReviewResponse;
  getDueReviewsSummaryRequest: GetDueReviewsSummaryRequest;
  getDueReviewsSummaryResponse: GetDueReviewsSummaryResponse;
}
/**
 * Tolerant-reader envelope shape. Accepts a legacy (pre-M9.2) 7-field envelope AND an enriched one. The generic `version` accepts any MAJOR.MINOR.PATCH; a concrete event contract pins its envelope MAJOR to its own x-contract.version (see events/*.json). Every M9.2 field is optional here; a new producer emits EnrichedEventEnvelope.
 */
export interface EventEnvelope {
  /**
   * Unique event identifier (UUID) for deduplication and idempotency (§C9 event_id).
   */
  eventId: string;
  /**
   * Semantic domain fact, past tense, e.g. "study.session.completed" (§C9 event_type). Does not change when the payload schema changes.
   */
  type: string;
  /**
   * CONTRACT version of this event type, MAJOR.MINOR.PATCH (§C9 event_version). A breaking payload change increments the MAJOR.
   */
  version: string;
  /**
   * When the fact happened (committing transaction time), ISO-8601 UTC (§C9 occurred_at).
   */
  occurredAt: string;
  /**
   * LEGACY single trace/correlation identifier. Retained during the M9.2 deprecation window; the legacy-upgrade rule maps it to correlationId when correlationId is absent. New producers set correlationId directly.
   */
  traceId: string;
  /**
   * The producing domain / context identity, e.g. "kpss-core" (§C9 producer).
   */
  producer: string;
  /**
   * Domain payload — a bounded set of stable IDs + small immutable facts (§C9.1). The generic slot; concrete event contracts narrow this.
   */
  payload: unknown;
  /**
   * M9.2 — the root logical operation this event belongs to (§C9 correlation_id / §O10). Minted at the root, propagated UNCHANGED. TOLERANT domain: for an un-upgraded legacy event this is absent, and the legacy-upgrade rule copies `traceId` here VERBATIM (any non-empty string). A NEW producer emits a strict LineageId — see EnrichedEventEnvelope.
   */
  correlationId?: string;
  /**
   * M9.2 — the immediate causal parent (§C9 causation_id / §O10): the command/event/job id that directly caused this event. `null` at a genuine root or for an un-upgraded legacy event. NEVER equal to this event's own eventId; NEVER equal to correlationId.
   */
  causationId?: string | null;
  /**
   * M9.2 — the kind of aggregate the fact is about (§C9 aggregate_type), promoted from domain_outbox.aggregate_type, e.g. "study_session". Plain identifier; no DB table/FK semantics.
   */
  aggregateType?: string;
  /**
   * M9.2 — the specific aggregate instance (§C9 aggregate_id), promoted from domain_outbox.aggregate_id. The ordering / partition key for an ordered stream (§C10). Plain identifier only.
   */
  aggregateId?: string;
  /**
   * M9.2 — producer-assigned monotonic per-aggregate sequence for an ORDERED stream (§C9 aggregate_version, §C10 stream_sequence — the same signal). Present ONLY when the producer has authoritative sequence data for a genuinely ordered stream; ABSENT otherwise (no current KPSS-OS stream is authoritatively ordered). NEVER fabricated, NEVER derived from a global row id.
   */
  aggregateVersion?: number;
  /**
   * M9.2 — W3C Trace Context of the producing span (§C9 trace context / §O4 / §O9). The consumer starts a NEW trace linked to this span; business lineage travels via correlationId/causationId, not one giant trace.
   */
  traceparent?: string;
  /**
   * M9.2 — opaque W3C `tracestate`, carried through UNCHANGED (§O4).
   */
  tracestate?: string;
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
