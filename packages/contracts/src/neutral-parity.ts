/**
 * @fileoverview Compile-time parity lock between the hand-written @kpss/contracts
 * surface and the JSON-Schema-generated neutral types (roadmap §M9.1 / §M11).
 *
 * This file is HAND-WRITTEN (not generated). It contains only type-level
 * assertions — zero runtime output. `npm run typecheck` fails if the neutral
 * contract pipeline ever produces a type that is not structurally equivalent to
 * (or, where noted, compatible with) the legacy type it is meant to replace.
 *
 * The companion runtime checks (schema validity, data-level field-loss
 * detection, codegen freshness, double-generation determinism) live in
 * `src/__tests__/neutral-contracts.test.ts`.
 */

import type {
  EventEnvelope as LegacyEventEnvelope,
  EnrichedEventEnvelope as LegacyEnrichedEventEnvelope,
  NormalizedEventEnvelope as LegacyNormalizedEventEnvelope,
} from "./events.js";
import type {
  DueReviewsSummaryDto as LegacyDueReviewsSummaryDto,
  SrItemDto as LegacySrItemDto,
  SrItemStatus as LegacySrItemStatus,
  SrRefType as LegacySrRefType,
  SrReviewResult as LegacySrReviewResult,
  SrStep as LegacySrStep,
  SubmitSrReviewRequest as LegacySubmitSrReviewRequest,
  SubmitSrReviewResponse as LegacySubmitSrReviewResponse,
} from "./progress.js";
import type {
  GetStudySessionSnapshotRequest as W4aGetSnapshotRequest,
  GetStudySessionSnapshotResponse as W4aGetSnapshotResponse,
  StudySessionChangedPayload as W4aChangedPayload,
  StudySessionSnapshotFailureCode as W4aSnapshotFailureCode,
  StudySessionSnapshotItem as W4aSnapshotItem,
} from "./study-session-changed-events.js";
import type {
  PLANNER_DAY_PHASES as W4lPhases,
  PLANNER_DAY_SNAPSHOT_FAILURE_CODES as W4lFailureCodes,
  PLANNER_TASK_STATUSES as W4lTaskStatuses,
  PLANNER_TASK_TYPES as W4lTaskTypes,
  PlannerDayChangedEvent as W4lChangedEvent,
  PlannerDaySnapshotFailureCode as W4lSnapshotFailureCode,
  PlannerDaySnapshotRequest as W4lSnapshotRequest,
  PlannerDaySnapshotResponse as W4lSnapshotResponse,
  PlannerDayState as W4lDayState,
  PlannerTaskState as W4lTaskState,
  isPlannerDayState as W4lDayStateGuard,
  isPlannerDaySnapshotRequest as W4lRequestGuard,
  isPlannerDaySnapshotResponse as W4lResponseGuard,
  validatePlannerDayChangedEvent as W4lEventGuard,
} from "./planner-day-changed-events.js";
import type {
  PlannerPhase as LegacyPlannerPhase,
  PlannerTaskStatus as LegacyPlannerTaskStatus,
  PlannerTaskType as LegacyPlannerTaskType,
} from "./planner.js";
import type {
  ASSESSMENT_EXAM_SNAPSHOT_FAILURE_CODES as W4mFailureCodes,
  ASSESSMENT_EXAM_TYPES as W4mExamTypes,
  AssessmentExamChangedEvent as W4mChangedEvent,
  AssessmentExamLiveState as W4mLiveState,
  AssessmentExamSnapshotFailureCode as W4mSnapshotFailureCode,
  AssessmentExamSnapshotRequest as W4mSnapshotRequest,
  AssessmentExamSnapshotResponse as W4mSnapshotResponse,
  AssessmentExamState as W4mState,
  AssessmentExamSubjectResult as W4mSubjectResult,
  AssessmentExamTombstone as W4mTombstone,
  AssessmentExamType as W4mExamType,
  isAssessmentExamLiveState as W4mLiveStateGuard,
  isAssessmentExamSnapshotRequest as W4mRequestGuard,
  isAssessmentExamSnapshotResponse as W4mResponseGuard,
  isAssessmentExamState as W4mStateGuard,
  isAssessmentExamTombstone as W4mTombstoneGuard,
  validateAssessmentExamChangedEvent as W4mEventGuard,
} from "./assessment-exam-changed-events.js";
import type { ExamTypeDto as LegacyExamTypeDto } from "./exams.js";
import type {
  REVIEW_ITEM_SNAPSHOT_FAILURE_CODES as W4nReviewFailureCodes,
  REVIEW_ITEM_STEPS as W4nReviewSteps,
  ReviewItemChangedEvent as W4nReviewChangedEvent,
  ReviewItemLiveState as W4nReviewLiveState,
  ReviewItemSnapshotFailureCode as W4nReviewSnapshotFailureCode,
  ReviewItemSnapshotRequest as W4nReviewSnapshotRequest,
  ReviewItemSnapshotResponse as W4nReviewSnapshotResponse,
  ReviewItemState as W4nReviewState,
  ReviewItemStep as W4nReviewStep,
  ReviewItemTombstone as W4nReviewTombstone,
  isReviewItemLiveState as W4nReviewLiveStateGuard,
  isReviewItemSnapshotRequest as W4nReviewRequestGuard,
  isReviewItemSnapshotResponse as W4nReviewResponseGuard,
  isReviewItemState as W4nReviewStateGuard,
  isReviewItemTombstone as W4nReviewTombstoneGuard,
  validateReviewItemChangedEvent as W4nReviewEventGuard,
} from "./review-item-changed-events.js";
import type {
  INSIGHT_SEVERITIES as W4nInsightSeverities,
  INSIGHT_SNAPSHOT_FAILURE_CODES as W4nInsightFailureCodes,
  INSIGHT_STATUSES as W4nInsightStatuses,
  INSIGHT_TYPES as W4nInsightTypes,
  InsightChangedEvent as W4nInsightChangedEvent,
  InsightLiveState as W4nInsightLiveState,
  InsightSnapshotFailureCode as W4nInsightSnapshotFailureCode,
  InsightSnapshotRequest as W4nInsightSnapshotRequest,
  InsightSnapshotResponse as W4nInsightSnapshotResponse,
  InsightState as W4nInsightState,
  InsightTombstone as W4nInsightTombstone,
  isInsightLiveState as W4nInsightLiveStateGuard,
  isInsightSnapshotRequest as W4nInsightRequestGuard,
  isInsightSnapshotResponse as W4nInsightResponseGuard,
  isInsightState as W4nInsightStateGuard,
  isInsightTombstone as W4nInsightTombstoneGuard,
  validateInsightChangedEvent as W4nInsightEventGuard,
} from "./insight-changed-events.js";
import type {
  InsightSeverity as LegacyInsightSeverity,
  InsightStatus as LegacyInsightStatus,
  InsightType as LegacyInsightType,
} from "./analytics.js";
import type {
  LEARNER_HOME_SOURCE_NAMES as W4oSourceNames,
  LEARNER_HOME_STREAM_STATES as W4oStreamStates,
  LEARNER_HOME_TILE_STATUSES as W4oTileStatuses,
  LearnerHomeActiveInsight as W4oActiveInsight,
  LearnerHomeAtRiskTopic as W4oAtRiskTopic,
  LearnerHomeRequest as W4oRequest,
  LearnerHomeResponse as W4oResponse,
  LearnerHomeSourceFreshness as W4oSourceFreshness,
  LearnerHomeTask as W4oTask,
  LearnerHomeTile as W4oTile,
  LearnerHomeTileValues as W4oTileValues,
  LearnerHomeTiles as W4oTiles,
  isLearnerHomeRequest as W4oRequestGuard,
  isLearnerHomeResponse as W4oResponseGuard,
} from "./learner-home-read-model.js";
import type {
  LearnerHomeExamTrend as W4oExamTrend,
  LearnerHomeProgramStart as W4oProgramStart,
  LearnerHomeWeekSummary as W4oWeekSummary,
} from "./learner-home-metrics.js";
import type * as neutral from "./generated/index.js";

// --- assertion helpers -----------------------------------------------------

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

/** Compiles only when `T` is exactly `true`. */
export type Expect<T extends true> = T;

/** Compiles only when `Sub` is assignable to `Super`. */
export type Assignable<Sub, Super> = Sub extends Super ? true : false;

// --- shared primitives ---------------------------------------------------------

export type _SrStep = Expect<Equal<LegacySrStep, neutral.SrStep>>;
export type _SrRefType = Expect<Equal<LegacySrRefType, neutral.SrRefType>>;
export type _SrItemStatus = Expect<Equal<LegacySrItemStatus, neutral.SrItemStatus>>;
export type _SrReviewResult = Expect<Equal<LegacySrReviewResult, neutral.SrReviewResult>>;

// --- event envelope (M9.2 enriched, tolerant-reader base) --------------------

// The legacy envelope is generic (`EventEnvelope<T = unknown>`); the neutral
// envelope pins the payload slot to `unknown`. Both carry the M9.2 additive
// metadata as OPTIONAL — a legacy 7-field envelope still satisfies them. They
// must be identical at that instantiation.
export type _EventEnvelope = Expect<Equal<LegacyEventEnvelope<unknown>, neutral.EventEnvelope>>;

// A new producer emits the enriched shape — lineage + aggregate identity always
// present. Hand-written and generated must be identical.
export type _EnrichedEventEnvelope = Expect<
  Equal<LegacyEnrichedEventEnvelope<unknown>, neutral.EnrichedEventEnvelope>
>;

// Three intentionally-DISTINCT shapes during the rolling migration:
//   EventEnvelope      — tolerant base (rolling deploy); every M9.2 field optional.
//   NormalizedEventEnvelope — consumer view after the legacy adapter:
//     correlationId GUARANTEED (may be a legacy-compatible value, NOT necessarily
//     a strict LineageId), causationId GUARANTEED (nullable). No neutral
//     counterpart by design — a real published event's aggregate identity is
//     owned by the relay (M9.3).
//   EnrichedEventEnvelope — STRICT new-producer shape: strict correlationId,
//     aggregateType + aggregateId required.
export type _NormalizedIsEnvelope = Expect<
  Assignable<LegacyNormalizedEventEnvelope<unknown>, neutral.EventEnvelope>
>;
// Enriched IS-A Normalized (it has everything Normalized guarantees, plus more)…
export type _EnrichedIsNormalized = Expect<
  Assignable<LegacyEnrichedEventEnvelope<unknown>, LegacyNormalizedEventEnvelope<unknown>>
>;
// …but Normalized is NOT an Enriched — it lacks the required aggregate identity.
// prettier-ignore
// @ts-expect-error — Normalized has no required aggregateType/aggregateId
export type _NormalizedIsNotEnriched = Expect<Assignable<LegacyNormalizedEventEnvelope<unknown>, LegacyEnrichedEventEnvelope<unknown>>>;

// No hand-written `StudySessionCompletedEvent` exists — assert the generated one
// really is an EventEnvelope carrying the bounded payload, and that the
// discriminant literal is exactly the DB-emitted `domain_outbox` event type.
export type _StudySessionEventIsEnvelope = Expect<
  Assignable<neutral.StudySessionCompletedEvent, LegacyEventEnvelope<neutral.StudySessionCompletedPayload>>
>;
export type _StudySessionEventDiscriminant = Expect<
  Equal<neutral.StudySessionCompletedEvent["type"], "study.session.completed">
>;
export type _StudySessionPayload = Expect<
  Equal<
    neutral.StudySessionCompletedPayload,
    { studySessionId: string; userId: string; subjectId: string; topicId: string | null }
  >
>;

// --- study.session.completed v2 (M9.3 authoritative Progress producer) --------
//
// v1 (above) is retained as the historical Core producer contract. v2 is the
// CURRENT authoritative contract: the Progress service emits the strict enriched
// shape, and the payload identity domain is a breaking change (curriculum-key
// strings, not Core UUIDs; `topicId` required non-null). Same semantic
// eventType — one type, two contract majors.

// v2 IS a strict EnrichedEventEnvelope (the new-producer shape), not merely the
// tolerant base — its generated type is assignable to the hand-written enriched
// envelope instantiated at the v2 payload, and its discriminant is exact.
export type _StudySessionV2EventIsEnriched = Expect<
  Assignable<neutral.StudySessionCompletedV2Event, LegacyEnrichedEventEnvelope<neutral.StudySessionCompletedV2Payload>>
>;
export type _StudySessionV2EventDiscriminant = Expect<
  Equal<neutral.StudySessionCompletedV2Event["type"], "study.session.completed">
>;
// v2 payload — all four ids REQUIRED; `topicId` is a plain `string`, never nullable.
export type _StudySessionV2Payload = Expect<
  Equal<
    neutral.StudySessionCompletedV2Payload,
    { studySessionId: string; userId: string; subjectId: string; topicId: string }
  >
>;
// v1 payload != v2 payload — they are genuinely distinct shapes.
// prettier-ignore
// @ts-expect-error — v1 topicId is `string | null`, v2 topicId is `string` — not equal
export type _NegV1EqualsV2Payload = Expect<Equal<neutral.StudySessionCompletedPayload, neutral.StudySessionCompletedV2Payload>>;
// v2 topicId is not optional and not nullable.
type _V2PayloadNullableTopic = { studySessionId: string; userId: string; subjectId: string; topicId: string | null };
// prettier-ignore
// @ts-expect-error — v2 topicId is required non-null, so a nullable-topic shape is not equal
export type _NegV2TopicNullable = Expect<Equal<neutral.StudySessionCompletedV2Payload, _V2PayloadNullableTopic>>;
type _V2PayloadOptionalTopic = { studySessionId: string; userId: string; subjectId: string; topicId?: string };
// prettier-ignore
// @ts-expect-error — v2 topicId is required, so an optional-topic shape is not equal
export type _NegV2TopicOptional = Expect<Equal<neutral.StudySessionCompletedV2Payload, _V2PayloadOptionalTopic>>;

// --- Wave 2 W2-A: Account Lifecycle Stage-1 contracts (MIGRATION_ROADMAP §M12.4) --
//
// No hand-written legacy type exists — Account Lifecycle is greenfield (§FTA6).
// These locks assert the generated shapes are exactly the canonical Stage-1
// surface: canonical standing wire values, the §FTA6 status-change discriminator,
// strict enriched-envelope events reusing the M9.2 envelope, and minimum-complete
// payloads with no credential / KE-role / identity-storage field.

// Canonical AccountStanding wire states — EXACTLY the four §FTA6 / §M12.1 values.
export type _AccountStandingState = Expect<
  Equal<neutral.AccountStandingState, 'active' | 'suspended' | 'pending_deletion' | 'terminated'>
>;
// The §FTA6 `account.status.changed` discriminator — EXACTLY these four.
export type _AccountStatusChange = Expect<
  Equal<neutral.AccountStatusChange, 'suspended' | 'reactivated' | 'deletion_requested' | 'terminated'>
>;
// AccountStanding representation — the Supabase `sub` (plain string UUID) + standing, nothing else.
export type _AccountStanding = Expect<
  Equal<neutral.AccountStanding, { userId: string; standing: neutral.AccountStandingState }>
>;

// Every account.* event is a STRICT EnrichedEventEnvelope (new-producer shape),
// reusing the M9.2 envelope — never a second envelope — with an exact discriminant.
export type _AccountRegisteredEventIsEnriched = Expect<
  Assignable<neutral.AccountRegisteredEvent, LegacyEnrichedEventEnvelope<neutral.AccountRegisteredPayload>>
>;
export type _AccountRegisteredDiscriminant = Expect<
  Equal<neutral.AccountRegisteredEvent['type'], 'account.registered'>
>;
export type _AccountStatusChangedEventIsEnriched = Expect<
  Assignable<neutral.AccountStatusChangedEvent, LegacyEnrichedEventEnvelope<neutral.AccountStatusChangedPayload>>
>;
export type _AccountStatusChangedDiscriminant = Expect<
  Equal<neutral.AccountStatusChangedEvent['type'], 'account.status.changed'>
>;
// account.status.changed REQUIRES the canonical `aggregateVersion` ordering primitive —
// account standing is a genuinely ordered per-account stream (§C10 / §FTA41 "events
// idempotent by status version"). It is a required `number`, never `number | undefined`.
export type _AccountStatusChangedRequiresAggregateVersion = Expect<
  Equal<neutral.AccountStatusChangedEvent['aggregateVersion'], number>
>;
// prettier-ignore
// @ts-expect-error — aggregateVersion cannot be omitted from AccountStatusChangedEvent
export type _NegAccountStatusChangedOmitsAggregateVersion = Expect<Assignable<Omit<neutral.AccountStatusChangedEvent, 'aggregateVersion'>, neutral.AccountStatusChangedEvent>>;
// R4 — the other two account.* events keep `aggregateVersion` OPTIONAL (canonical docs
// require the status sequence only for account.status.changed).
export type _AccountRegisteredAggregateVersionOptional = Expect<
  Equal<neutral.AccountRegisteredEvent['aggregateVersion'], number | undefined>
>;
export type _AccountDeletionRequestedAggregateVersionOptional = Expect<
  Equal<neutral.AccountDeletionRequestedEvent['aggregateVersion'], number | undefined>
>;
export type _AccountDeletionRequestedEventIsEnriched = Expect<
  Assignable<neutral.AccountDeletionRequestedEvent, LegacyEnrichedEventEnvelope<neutral.AccountDeletionRequestedPayload>>
>;
// The deletion-request event is a REQUEST, not a completion — its discriminant is exact.
export type _AccountDeletionRequestedDiscriminant = Expect<
  Equal<neutral.AccountDeletionRequestedEvent['type'], 'account.deletion_requested'>
>;

// account.status.changed payload — the minimum semantically-complete state-change fact.
export type _AccountStatusChangedPayload = Expect<
  Equal<
    neutral.AccountStatusChangedPayload,
    { userId: string; standing: neutral.AccountStandingState; change: neutral.AccountStatusChange }
  >
>;
// account.registered / account.deletion_requested payloads carry only the subject id.
export type _AccountRegisteredPayload = Expect<Equal<neutral.AccountRegisteredPayload, { userId: string }>>;
export type _AccountDeletionRequestedPayload = Expect<
  Equal<neutral.AccountDeletionRequestedPayload, { userId: string }>
>;

// W2-OWN-1 / W2-OWN-2 (decided 2026-11-11 by delegated owner authority): the deletion cancellation
// and the platform-global restriction events. Both are strict enriched envelopes on the account
// stream and REQUIRE `aggregateVersion` (the same per-account status sequence as account.status.changed).
export type _AccountDeletionCancelledEventIsEnriched = Expect<
  Assignable<neutral.AccountDeletionCancelledEvent, LegacyEnrichedEventEnvelope<neutral.AccountDeletionCancelledPayload>>
>;
export type _AccountDeletionCancelledDiscriminant = Expect<
  Equal<neutral.AccountDeletionCancelledEvent['type'], 'account.deletion_cancelled'>
>;
export type _AccountDeletionCancelledRequiresAggregateVersion = Expect<
  Equal<neutral.AccountDeletionCancelledEvent['aggregateVersion'], number>
>;
export type _AccountDeletionCancelledPayload = Expect<
  Equal<neutral.AccountDeletionCancelledPayload, { userId: string; restoredStanding: neutral.AccountStandingState }>
>;
// The restriction vocabulary — EXACTLY these two (W2-OWN-2).
export type _AccountRestriction = Expect<Equal<neutral.AccountRestriction, 'global_lock' | 'step_up_required'>>;
export type _AccountRestrictionChange = Expect<Equal<neutral.AccountRestrictionChange, 'set' | 'cleared'>>;
export type _AccountRestrictionsChangedEventIsEnriched = Expect<
  Assignable<neutral.AccountRestrictionsChangedEvent, LegacyEnrichedEventEnvelope<neutral.AccountRestrictionsChangedPayload>>
>;
export type _AccountRestrictionsChangedDiscriminant = Expect<
  Equal<neutral.AccountRestrictionsChangedEvent['type'], 'account.restrictions.changed'>
>;
export type _AccountRestrictionsChangedRequiresAggregateVersion = Expect<
  Equal<neutral.AccountRestrictionsChangedEvent['aggregateVersion'], number>
>;
export type _AccountRestrictionsChangedPayload = Expect<
  Equal<
    neutral.AccountRestrictionsChangedPayload,
    {
      userId: string;
      restriction: neutral.AccountRestriction;
      change: neutral.AccountRestrictionChange;
      restrictions: neutral.AccountRestriction[];
    }
  >
>;

// Command shapes: admin commands carry only the target id; self-service deletion has no request body.
export type _SuspendAccountRequest = Expect<Equal<neutral.SuspendAccountRequest, { userId: string }>>;
export type _ReactivateAccountRequest = Expect<Equal<neutral.ReactivateAccountRequest, { userId: string }>>;
export type _RequestAccountDeletionResponse = Expect<
  Equal<neutral.RequestAccountDeletionResponse, { userId: string; standing: neutral.AccountStandingState }>
>;

// fail-closed: the standing enum is a literal union, never a bare string, and never
// carries an invented state (`deleted` / `disabled` / `banned` / `locked` / `archived`).
type _AccountStandingPlusInvented = 'active' | 'suspended' | 'pending_deletion' | 'terminated' | 'deleted';
// prettier-ignore
// @ts-expect-error — AccountStandingState is a string-literal union, not `string`
export type _NegAccountStandingIsString = Expect<Equal<neutral.AccountStandingState, string>>;
// prettier-ignore
// @ts-expect-error — no invented `deleted` state exists in v1
export type _NegAccountStandingInventedState = Expect<Equal<neutral.AccountStandingState, _AccountStandingPlusInvented>>;

// --- shared SR item ----------------------------------------------------------

export type _SrItem = Expect<Equal<LegacySrItemDto, neutral.SrItem>>;

// --- command: progress.submitSrReview --------------------------------------

export type _SubmitSrReviewRequest = Expect<
  Equal<LegacySubmitSrReviewRequest, neutral.SubmitSrReviewRequest>
>;
export type _SubmitSrReviewResponse = Expect<
  Equal<LegacySubmitSrReviewResponse, neutral.SubmitSrReviewResponse>
>;

// --- query: progress.getDueReviewsSummary ---------------------------------

// Legacy response DTO must be identical to the generated response.
export type _GetDueReviewsSummaryResponse = Expect<
  Equal<LegacyDueReviewsSummaryDto, neutral.GetDueReviewsSummaryResponse>
>;

// The request has no single legacy type (the route reads `ctx.query.today`);
// lock its shape explicitly.
export type _GetDueReviewsSummaryRequest = Expect<
  Equal<neutral.GetDueReviewsSummaryRequest, { today?: string }>
>;

// --- fail-closed proof (Codex PART 13) ------------------------------------------
//
// `Equal<>` must NOT report a false positive. Each line below asserts a
// deliberately WRONG equality; the `@ts-expect-error` is only satisfied while
// `Equal<>` correctly returns `false` (so `Expect<false>` is a type error). If
// the compile-time lock ever stopped being fail-closed, `npm run typecheck`
// would fail here on the now-unused directives.

type PayloadOptionalTopic = { studySessionId: string; userId: string; subjectId: string; topicId?: string | null };

// prettier-ignore
// @ts-expect-error — SrStep is a numeric literal union, not `number`
export type _NegSrStep = Expect<Equal<neutral.SrStep, number>>;
// prettier-ignore
// @ts-expect-error — SrReviewResult is a string-literal union, not `string`
export type _NegSrReviewResult = Expect<Equal<neutral.SrReviewResult, string>>;
// prettier-ignore
// @ts-expect-error — the event discriminant is a single literal, not `string`
export type _NegDiscriminant = Expect<Equal<neutral.StudySessionCompletedEvent["type"], string>>;
// prettier-ignore
// @ts-expect-error — payload topicId is required (nullable), so it cannot be optional
export type _NegPayloadTopicId = Expect<Equal<neutral.StudySessionCompletedPayload, PayloadOptionalTopic>>;
// prettier-ignore
// @ts-expect-error — SrItem has more fields than just an id
export type _NegSrItem = Expect<Equal<neutral.SrItem, { id: string }>>;
// prettier-ignore
// @ts-expect-error — the command response is not the same shape as the request
export type _NegCommandShapes = Expect<Equal<neutral.SubmitSrReviewRequest, neutral.SubmitSrReviewResponse>>;

// --- W3-F: the selected-Preparation request is EXACT-EMPTY (MIGRATION_ROADMAP §M13.4) ----------------------------
// The request carries no client-controlled input. A plain `interface X {}` would accept ANY object in TypeScript, so
// the generator emits an explicitly-closed empty object as `Record<string, never>`: `{}` compiles, every extra property
// does not. These locks make `npm run typecheck` fail if the generator ever regresses to a permissive empty type.

export type _SelectedPreparationRequestIsExactEmpty = Expect<Equal<neutral.GetSelectedPreparationRequest, Record<string, never>>>;
// prettier-ignore
// @ts-expect-error — an identity-like property is NOT assignable to the exact-empty request
export type _NegSelectedPreparationRequestUserId = Expect<Assignable<{ userId: string }, neutral.GetSelectedPreparationRequest>>;
// prettier-ignore
// @ts-expect-error — an ARBITRARY property is rejected too: the guarantee is exact-empty, not a banned-name list
export type _NegSelectedPreparationRequestAnything = Expect<Assignable<{ anything: string }, neutral.GetSelectedPreparationRequest>>;

// --- W4-A: the Progress study-session projection source contract (MIGRATION_ROADMAP §M14 Step 1, §R8–§R10) ---------
// `study.session.changed` v1 is an ORDERED-stream event: the learner study-session stream sequence is the REQUIRED
// `aggregateVersion`; the payload field set is exactly the declared projection-relevant state (no task link, no
// free-text source, no preparation id); the snapshot item is the same state without the event-only fields.

export type _W4aChangedPayload = Expect<Equal<W4aChangedPayload, neutral.StudySessionChangedPayload>>;
export type _W4aSnapshotItem = Expect<Equal<W4aSnapshotItem, neutral.StudySessionSnapshotItem>>;
export type _W4aSnapshotRequest = Expect<Equal<W4aGetSnapshotRequest, neutral.GetStudySessionSnapshotRequest>>;
export type _W4aSnapshotResponse = Expect<Equal<W4aGetSnapshotResponse, neutral.GetStudySessionSnapshotResponse>>;
export type _W4aSnapshotFailureCode = Expect<Equal<W4aSnapshotFailureCode, neutral.GetStudySessionSnapshotFailureCode>>;
export type _W4aChangedEventType = Expect<Equal<neutral.StudySessionChangedEvent["type"], "study.session.changed">>;
export type _W4aChangedAggregateType = Expect<
  Equal<neutral.StudySessionChangedEvent["aggregateType"], "learner_study_sessions">
>;
export type _W4aChangedAggregateVersionRequired = Expect<Equal<neutral.StudySessionChangedEvent["aggregateVersion"], number>>;
export type _W4aChangedPayloadKeys = Expect<
  Equal<
    keyof neutral.StudySessionChangedPayload,
    | "userId"
    | "studySessionId"
    | "deleted"
    | "date"
    | "subjectId"
    | "topicId"
    | "questionCount"
    | "correct"
    | "wrong"
    | "blank"
    | "durationMin"
  >
>;
export type _W4aSnapshotItemKeys = Expect<
  Equal<
    keyof neutral.StudySessionSnapshotItem,
    "studySessionId" | "date" | "subjectId" | "topicId" | "questionCount" | "correct" | "wrong" | "blank" | "durationMin"
  >
>;
// prettier-ignore
// @ts-expect-error — `aggregateVersion` is REQUIRED on study.session.changed (an event without it is not assignable)
export type _NegW4aChangedOmitsAggregateVersion = Expect<Assignable<Omit<neutral.StudySessionChangedEvent, "aggregateVersion">, neutral.StudySessionChangedEvent>>;
// prettier-ignore
// @ts-expect-error — the payload carries NO task link: adding `taskId` makes the key set differ
export type _NegW4aChangedPayloadTaskId = Expect<Equal<keyof neutral.StudySessionChangedPayload, keyof neutral.StudySessionChangedPayload | "taskId">>;
// prettier-ignore
// @ts-expect-error — the snapshot item carries NO preparation id
export type _NegW4aSnapshotItemPreparationId = Expect<Equal<keyof neutral.StudySessionSnapshotItem, keyof neutral.StudySessionSnapshotItem | "preparationId">>;

// --- W4-C: the migrated-baseline Preparation resolution contract (MIGRATION_ROADMAP §M13.4, §R4) ---------------------
// IDENTITY + PROVENANCE ONLY. The response carries exactly `userId`, `preparationId` and a `migration_baseline` origin —
// never a full Preparation, the selected pointer, pins, timestamps or migration metadata; the request carries exactly the
// learner (`userId`) and no selector. `user_created` is unrepresentable in the response.

export type _W4cResponseKeys = Expect<Equal<keyof neutral.GetMigratedBaselinePreparationResponse, "userId" | "preparationId" | "origin">>;
export type _W4cRequestKeys = Expect<Equal<keyof neutral.GetMigratedBaselinePreparationRequest, "userId">>;
export type _W4cOriginIsExactlyMigrationBaseline = Expect<Equal<neutral.MigratedBaselinePreparationOrigin, "migration_baseline">>;
export type _W4cFailureCodes = Expect<
  Equal<neutral.GetMigratedBaselinePreparationFailureCode, "NO_MIGRATED_BASELINE_PREPARATION" | "MIGRATION_BASELINE_INTEGRITY_VIOLATION">
>;
// prettier-ignore
// @ts-expect-error — a `user_created` origin is NOT assignable: this query can never return one
export type _NegW4cUserCreatedOrigin = Expect<Assignable<{ userId: string; preparationId: string; origin: "user_created" }, neutral.GetMigratedBaselinePreparationResponse>>;
// prettier-ignore
// @ts-expect-error — the response carries NO ExamVersion pin (no full-Preparation leakage): the key set would differ
export type _NegW4cResponseExamVersion = Expect<Equal<keyof neutral.GetMigratedBaselinePreparationResponse, keyof neutral.GetMigratedBaselinePreparationResponse | "examVersionId">>;
// prettier-ignore
// @ts-expect-error — the request has NO selector: a `preparationId` / `selected` key would change the key set
export type _NegW4cRequestSelector = Expect<Equal<keyof neutral.GetMigratedBaselinePreparationRequest, keyof neutral.GetMigratedBaselinePreparationRequest | "preparationId">>;

// --- W4-G: the Account Lifecycle materialization-eligibility contract (MIGRATION_ROADMAP §M40.1, §M32) -----------------
// ONE MINIMAL FACT. The response carries exactly the learner echo and `eligible: true` — never an AccountStanding, a
// standing value, a statusVersion, timestamps or any metadata; the request carries exactly the learner (`userId`) and no
// selector. A refusal is a typed failure, never `eligible: false` (unrepresentable in the generated TypeScript type).

export type _W4gResponseKeys = Expect<Equal<keyof neutral.GetMaterializationEligibilityResponse, "userId" | "eligible">>;
export type _W4gRequestKeys = Expect<Equal<keyof neutral.GetMaterializationEligibilityRequest, "userId">>;
export type _W4gEligibleIsExactlyTrue = Expect<Equal<neutral.GetMaterializationEligibilityResponse["eligible"], true>>;
export type _W4gFailureCodes = Expect<
  Equal<neutral.GetMaterializationEligibilityFailureCode, "MATERIALIZATION_NOT_ELIGIBLE" | "MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED">
>;
// prettier-ignore
// @ts-expect-error — `eligible: false` is NOT assignable: a refusal is a typed failure, never a negative success
export type _NegW4gEligibleFalse = Expect<Assignable<{ userId: string; eligible: false }, neutral.GetMaterializationEligibilityResponse>>;
// prettier-ignore
// @ts-expect-error — the response carries NO standing: the key set would differ
export type _NegW4gResponseStanding = Expect<Equal<keyof neutral.GetMaterializationEligibilityResponse, keyof neutral.GetMaterializationEligibilityResponse | "standing">>;
// prettier-ignore
// @ts-expect-error — the response carries NO statusVersion: the key set would differ
export type _NegW4gResponseStatusVersion = Expect<Equal<keyof neutral.GetMaterializationEligibilityResponse, keyof neutral.GetMaterializationEligibilityResponse | "statusVersion">>;
// prettier-ignore
// @ts-expect-error — the request has NO selector: a `preparationId` / `cursor` key would change the key set
export type _NegW4gRequestSelector = Expect<Equal<keyof neutral.GetMaterializationEligibilityRequest, keyof neutral.GetMaterializationEligibilityRequest | "preparationId">>;

// --- W4-D: the runtime guard module stays typed by the GENERATED contract (no hand-copied DTO) --------------------
import type {
  isGetMigratedBaselinePreparationRequest as W4dRequestGuard,
  isGetMigratedBaselinePreparationResponse as W4dResponseGuard,
  MIGRATED_BASELINE_PREPARATION_FAILURE_CODES as W4dFailureCodes,
  MIGRATED_BASELINE_PREPARATION_ORIGIN as W4dOrigin,
} from "./migrated-baseline-preparation.js";

export type _W4dFailureCodesMatchGenerated = Expect<
  Equal<(typeof W4dFailureCodes)[number], neutral.GetMigratedBaselinePreparationFailureCode>
>;
export type _W4dOriginMatchesGenerated = Expect<Equal<typeof W4dOrigin, neutral.MigratedBaselinePreparationOrigin>>;
export type _W4dResponseGuardNarrowsToGenerated = Expect<
  Equal<typeof W4dResponseGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetMigratedBaselinePreparationResponse>
>;
export type _W4dRequestGuardNarrowsToGenerated = Expect<
  Equal<typeof W4dRequestGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetMigratedBaselinePreparationRequest>
>;

// --- W4-L: the Planner projection source contract (docs/architecture/W4L_PLANNER_SOURCE.md §2, §R8–§R10) ------------
// `planner.day.changed` v1 is an ORDERED-stream event (one per changed program day, the day's COMPLETE state): the
// learner planner stream sequence is the REQUIRED `aggregateVersion`; the day / task key sets are exactly the declared
// projection state (no note / edit_note / cancel_note, no timestamps, no carry-chain id); a snapshot page carries the
// SAME `PlannerDayState`. The enum domains are the hand-written planner DTO enums (= the planner DDL CHECK sets).

export type _W4lDayState = Expect<Equal<W4lDayState, neutral.PlannerDayState>>;
export type _W4lTaskState = Expect<Equal<W4lTaskState, neutral.PlannerTaskState>>;
export type _W4lSnapshotRequest = Expect<Equal<W4lSnapshotRequest, neutral.GetPlannerDaySnapshotRequest>>;
export type _W4lSnapshotResponse = Expect<Equal<W4lSnapshotResponse, neutral.GetPlannerDaySnapshotResponse>>;
export type _W4lSnapshotFailureCode = Expect<Equal<W4lSnapshotFailureCode, neutral.GetPlannerDaySnapshotFailureCode>>;
export type _W4lFailureCodesConst = Expect<Equal<(typeof W4lFailureCodes)[number], neutral.GetPlannerDaySnapshotFailureCode>>;
export type _W4lPhase = Expect<Equal<LegacyPlannerPhase, neutral.PlannerPhase>>;
export type _W4lTaskType = Expect<Equal<LegacyPlannerTaskType, neutral.PlannerTaskType>>;
export type _W4lTaskStatus = Expect<Equal<LegacyPlannerTaskStatus, neutral.PlannerTaskStatus>>;
export type _W4lPhasesConst = Expect<Equal<(typeof W4lPhases)[number], neutral.PlannerPhase>>;
export type _W4lTaskTypesConst = Expect<Equal<(typeof W4lTaskTypes)[number], neutral.PlannerTaskType>>;
export type _W4lTaskStatusesConst = Expect<Equal<(typeof W4lTaskStatuses)[number], neutral.PlannerTaskStatus>>;
export type _W4lChangedEventType = Expect<Equal<neutral.PlannerDayChangedEvent["type"], "planner.day.changed">>;
export type _W4lChangedAggregateType = Expect<Equal<neutral.PlannerDayChangedEvent["aggregateType"], "learner_planner_days">>;
export type _W4lChangedAggregateVersionRequired = Expect<Equal<neutral.PlannerDayChangedEvent["aggregateVersion"], number>>;
export type _W4lChangedPayload = Expect<Equal<neutral.PlannerDayChangedEvent["payload"], neutral.PlannerDayState>>;
export type _W4lChangedEventIsEnriched = Expect<
  Assignable<neutral.PlannerDayChangedEvent, LegacyEnrichedEventEnvelope<neutral.PlannerDayState>>
>;
export type _W4lHandWrittenEventIsGenerated = Expect<Assignable<W4lChangedEvent, neutral.PlannerDayChangedEvent>>;
export type _W4lDayStateKeys = Expect<
  Equal<
    keyof neutral.PlannerDayState,
    "userId" | "programDayId" | "date" | "dayNumber" | "phase" | "isBuffer" | "isRestDay" | "isExamDay" | "closed" | "tasks"
  >
>;
export type _W4lTaskStateKeys = Expect<
  Equal<
    keyof neutral.PlannerTaskState,
    "taskId" | "type" | "status" | "title" | "subjectKey" | "topicKey" | "targetQuestions" | "carried" | "sortOrder"
  >
>;
export type _W4lDayGuardNarrows = Expect<Equal<typeof W4lDayStateGuard extends (v: unknown) => v is infer R ? R : never, W4lDayState>>;
export type _W4lEventGuardNarrows = Expect<Equal<typeof W4lEventGuard extends (v: unknown) => v is infer R ? R : never, W4lChangedEvent>>;
export type _W4lRequestGuardNarrows = Expect<
  Equal<typeof W4lRequestGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetPlannerDaySnapshotRequest>
>;
export type _W4lResponseGuardNarrows = Expect<
  Equal<typeof W4lResponseGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetPlannerDaySnapshotResponse>
>;
// prettier-ignore
// @ts-expect-error — `aggregateVersion` is REQUIRED on planner.day.changed (an event without it is not assignable)
export type _NegW4lChangedOmitsAggregateVersion = Expect<Assignable<Omit<neutral.PlannerDayChangedEvent, "aggregateVersion">, neutral.PlannerDayChangedEvent>>;
// prettier-ignore
// @ts-expect-error — the day carries NO free-text note: adding `note` makes the key set differ
export type _NegW4lDayStateNote = Expect<Equal<keyof neutral.PlannerDayState, keyof neutral.PlannerDayState | "note">>;
// prettier-ignore
// @ts-expect-error — the day carries NO seal timestamp (only the derived `closed` flag)
export type _NegW4lDayStateClosedAt = Expect<Equal<keyof neutral.PlannerDayState, keyof neutral.PlannerDayState | "closedAt">>;
// prettier-ignore
// @ts-expect-error — the task carries NO cancel note
export type _NegW4lTaskStateCancelNote = Expect<Equal<keyof neutral.PlannerTaskState, keyof neutral.PlannerTaskState | "cancelNote">>;
// prettier-ignore
// @ts-expect-error — the task carries NO carry-chain id (only the derived `carried` flag)
export type _NegW4lTaskStateCarriedFrom = Expect<Equal<keyof neutral.PlannerTaskState, keyof neutral.PlannerTaskState | "carriedFromTaskId">>;
// prettier-ignore
// @ts-expect-error — the phase domain is closed: an unknown phase is not a PlannerPhase
export type _NegW4lPhaseUnknown = Expect<Assignable<"tatil", neutral.PlannerPhase>>;

// --- W4-M: the Assessment (practice exams) projection source contract (docs/architecture/W4M_ASSESSMENT_SOURCE.md §2) --
// `assessment.exam.changed` v1 is an ORDERED-stream event (one per changed exam): the payload is EXACTLY ONE of a closed
// live state (the exam's COMPLETE state, no free text, no topic results) or a closed tombstone (`deleted: true` + the
// identity). The generated TS renders the schema's `oneOf` as `(Live | Tombstone) & <flat union record>`, which is
// mutually assignable with the hand-written discriminated union. A snapshot page carries the SAME live state. The
// exam-type domain is the hand-written Exams `ExamTypeDto`.

export type _W4mLiveState = Expect<Equal<W4mLiveState, neutral.AssessmentExamLiveState>>;
export type _W4mTombstone = Expect<Equal<W4mTombstone, neutral.AssessmentExamTombstone>>;
export type _W4mSubjectResult = Expect<Equal<W4mSubjectResult, neutral.AssessmentExamSubjectResult>>;
export type _W4mStateIsGenerated = Expect<Assignable<W4mState, neutral.AssessmentExamState>>;
export type _W4mGeneratedIsState = Expect<Assignable<neutral.AssessmentExamState, W4mState>>;
export type _W4mGeneratedOneOf = Expect<Equal<neutral.AssessmentExamState1, neutral.AssessmentExamLiveState | neutral.AssessmentExamTombstone>>;
export type _W4mSnapshotRequest = Expect<Equal<W4mSnapshotRequest, neutral.GetAssessmentExamSnapshotRequest>>;
export type _W4mSnapshotResponse = Expect<Equal<W4mSnapshotResponse, neutral.GetAssessmentExamSnapshotResponse>>;
export type _W4mSnapshotFailureCode = Expect<Equal<W4mSnapshotFailureCode, neutral.GetAssessmentExamSnapshotFailureCode>>;
export type _W4mFailureCodesConst = Expect<Equal<(typeof W4mFailureCodes)[number], neutral.GetAssessmentExamSnapshotFailureCode>>;
export type _W4mExamType = Expect<Equal<W4mExamType, neutral.AssessmentExamType>>;
export type _W4mExamTypeIsLegacy = Expect<Equal<LegacyExamTypeDto, neutral.AssessmentExamType>>;
export type _W4mExamTypesConst = Expect<Equal<(typeof W4mExamTypes)[number], neutral.AssessmentExamType>>;
export type _W4mChangedEventType = Expect<Equal<neutral.AssessmentExamChangedEvent["type"], "assessment.exam.changed">>;
export type _W4mChangedAggregateType = Expect<Equal<neutral.AssessmentExamChangedEvent["aggregateType"], "learner_exams">>;
export type _W4mChangedAggregateVersionRequired = Expect<Equal<neutral.AssessmentExamChangedEvent["aggregateVersion"], number>>;
export type _W4mChangedPayload = Expect<Equal<neutral.AssessmentExamChangedEvent["payload"], neutral.AssessmentExamState>>;
export type _W4mChangedEventIsEnriched = Expect<
  Assignable<neutral.AssessmentExamChangedEvent, LegacyEnrichedEventEnvelope<neutral.AssessmentExamState>>
>;
export type _W4mHandWrittenEventIsGenerated = Expect<Assignable<W4mChangedEvent, neutral.AssessmentExamChangedEvent>>;
export type _W4mLiveStateKeys = Expect<
  Equal<
    keyof neutral.AssessmentExamLiveState,
    "userId" | "examId" | "deleted" | "date" | "createdAt" | "type" | "totalQuestions" | "subjectResults"
  >
>;
export type _W4mTombstoneKeys = Expect<Equal<keyof neutral.AssessmentExamTombstone, "userId" | "examId" | "deleted">>;
export type _W4mSubjectResultKeys = Expect<
  Equal<keyof neutral.AssessmentExamSubjectResult, "subjectId" | "correct" | "wrong" | "blank" | "net">
>;
export type _W4mLiveDeletedFalse = Expect<Equal<neutral.AssessmentExamLiveState["deleted"], false>>;
export type _W4mTombstoneDeletedTrue = Expect<Equal<neutral.AssessmentExamTombstone["deleted"], true>>;
export type _W4mSnapshotItemIsLive = Expect<
  Equal<neutral.GetAssessmentExamSnapshotResponse["exams"], neutral.AssessmentExamLiveState[]>
>;
export type _W4mStateGuardNarrows = Expect<Equal<typeof W4mStateGuard extends (v: unknown) => v is infer R ? R : never, W4mState>>;
export type _W4mLiveGuardNarrows = Expect<
  Equal<typeof W4mLiveStateGuard extends (v: unknown) => v is infer R ? R : never, W4mLiveState>
>;
export type _W4mTombstoneGuardNarrows = Expect<
  Equal<typeof W4mTombstoneGuard extends (v: unknown) => v is infer R ? R : never, W4mTombstone>
>;
export type _W4mEventGuardNarrows = Expect<Equal<typeof W4mEventGuard extends (v: unknown) => v is infer R ? R : never, W4mChangedEvent>>;
export type _W4mRequestGuardNarrows = Expect<
  Equal<typeof W4mRequestGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetAssessmentExamSnapshotRequest>
>;
export type _W4mResponseGuardNarrows = Expect<
  Equal<typeof W4mResponseGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetAssessmentExamSnapshotResponse>
>;
// prettier-ignore
// @ts-expect-error — `aggregateVersion` is REQUIRED on assessment.exam.changed (an event without it is not assignable)
export type _NegW4mChangedOmitsAggregateVersion = Expect<Assignable<Omit<neutral.AssessmentExamChangedEvent, "aggregateVersion">, neutral.AssessmentExamChangedEvent>>;
// prettier-ignore
// @ts-expect-error — a live state without its live fields is NOT a payload (`deleted: false` requires every live field)
export type _NegW4mLiveWithoutFields = Expect<Assignable<{ userId: string; examId: string; deleted: false }, neutral.AssessmentExamState>>;
// prettier-ignore
// @ts-expect-error — a tombstone is `deleted: true` only
export type _NegW4mTombstoneDeletedFalse = Expect<Assignable<{ userId: string; examId: string; deleted: false }, neutral.AssessmentExamTombstone>>;
// prettier-ignore
// @ts-expect-error — the live state carries NO free-text name
export type _NegW4mLiveStateName = Expect<Equal<keyof neutral.AssessmentExamLiveState, keyof neutral.AssessmentExamLiveState | "name">>;
// prettier-ignore
// @ts-expect-error — the live state carries NO free-text note
export type _NegW4mLiveStateNote = Expect<Equal<keyof neutral.AssessmentExamLiveState, keyof neutral.AssessmentExamLiveState | "note">>;
// prettier-ignore
// @ts-expect-error — the live state carries NO topic results (a later v2 may add them)
export type _NegW4mLiveStateTopicResults = Expect<Equal<keyof neutral.AssessmentExamLiveState, keyof neutral.AssessmentExamLiveState | "topicResults">>;
// prettier-ignore
// @ts-expect-error — the exam-type domain is closed: an unknown type is not an AssessmentExamType
export type _NegW4mExamTypeUnknown = Expect<Assignable<"serbest", neutral.AssessmentExamType>>;

// --- W4-N: the Progress review-item projection source contract (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1) --
// `review.item.changed` v1 is an ORDERED-stream event (one per changed SR item) on the SECOND Progress aggregate
// (`learner_review_items`): the payload is EXACTLY ONE of a closed live state or a closed tombstone (`deleted: true` +
// the identity). The generated TS renders the schema's `oneOf` as `(Live | Tombstone) & <flat union record>`, mutually
// assignable with the hand-written discriminated union. `refType` / `status` are the owner's bounded strings (NOT the
// legacy closed enums); `currentStep` IS the shared `SrStep`.

export type _W4nReviewLiveState = Expect<Equal<W4nReviewLiveState, neutral.ReviewItemLiveState>>;
export type _W4nReviewTombstone = Expect<Equal<W4nReviewTombstone, neutral.ReviewItemTombstone>>;
export type _W4nReviewStateIsGenerated = Expect<Assignable<W4nReviewState, neutral.ReviewItemState>>;
export type _W4nReviewGeneratedIsState = Expect<Assignable<neutral.ReviewItemState, W4nReviewState>>;
export type _W4nReviewGeneratedOneOf = Expect<Equal<neutral.ReviewItemState1, neutral.ReviewItemLiveState | neutral.ReviewItemTombstone>>;
export type _W4nReviewSnapshotRequest = Expect<Equal<W4nReviewSnapshotRequest, neutral.GetReviewItemSnapshotRequest>>;
export type _W4nReviewSnapshotResponse = Expect<Equal<W4nReviewSnapshotResponse, neutral.GetReviewItemSnapshotResponse>>;
export type _W4nReviewSnapshotFailureCode = Expect<Equal<W4nReviewSnapshotFailureCode, neutral.GetReviewItemSnapshotFailureCode>>;
export type _W4nReviewFailureCodesConst = Expect<Equal<(typeof W4nReviewFailureCodes)[number], neutral.GetReviewItemSnapshotFailureCode>>;
export type _W4nReviewStep = Expect<Equal<W4nReviewStep, neutral.SrStep>>;
export type _W4nReviewStepIsLegacy = Expect<Equal<LegacySrStep, W4nReviewStep>>;
export type _W4nReviewStepsConst = Expect<Equal<(typeof W4nReviewSteps)[number], neutral.SrStep>>;
export type _W4nReviewLiveStep = Expect<Equal<neutral.ReviewItemLiveState["currentStep"], neutral.SrStep>>;
export type _W4nReviewRefTypeIsString = Expect<Equal<neutral.ReviewItemLiveState["refType"], string>>;
export type _W4nReviewStatusIsString = Expect<Equal<neutral.ReviewItemLiveState["status"], string>>;
export type _W4nReviewChangedEventType = Expect<Equal<neutral.ReviewItemChangedEvent["type"], "review.item.changed">>;
export type _W4nReviewChangedAggregateType = Expect<Equal<neutral.ReviewItemChangedEvent["aggregateType"], "learner_review_items">>;
export type _W4nReviewChangedAggregateVersionRequired = Expect<Equal<neutral.ReviewItemChangedEvent["aggregateVersion"], number>>;
export type _W4nReviewChangedPayload = Expect<Equal<neutral.ReviewItemChangedEvent["payload"], neutral.ReviewItemState>>;
export type _W4nReviewChangedEventIsEnriched = Expect<
  Assignable<neutral.ReviewItemChangedEvent, LegacyEnrichedEventEnvelope<neutral.ReviewItemState>>
>;
export type _W4nReviewHandWrittenEventIsGenerated = Expect<Assignable<W4nReviewChangedEvent, neutral.ReviewItemChangedEvent>>;
export type _W4nReviewLiveStateKeys = Expect<
  Equal<
    keyof neutral.ReviewItemLiveState,
    "userId" | "reviewItemId" | "deleted" | "refType" | "topicId" | "wrongAnswerId" | "currentStep" | "nextReviewDate" | "status" | "lapseCount"
  >
>;
export type _W4nReviewTombstoneKeys = Expect<Equal<keyof neutral.ReviewItemTombstone, "userId" | "reviewItemId" | "deleted">>;
export type _W4nReviewLiveDeletedFalse = Expect<Equal<neutral.ReviewItemLiveState["deleted"], false>>;
export type _W4nReviewTombstoneDeletedTrue = Expect<Equal<neutral.ReviewItemTombstone["deleted"], true>>;
export type _W4nReviewSnapshotItemIsLive = Expect<
  Equal<neutral.GetReviewItemSnapshotResponse["reviewItems"], neutral.ReviewItemLiveState[]>
>;
export type _W4nReviewStateGuardNarrows = Expect<
  Equal<typeof W4nReviewStateGuard extends (v: unknown) => v is infer R ? R : never, W4nReviewState>
>;
export type _W4nReviewLiveGuardNarrows = Expect<
  Equal<typeof W4nReviewLiveStateGuard extends (v: unknown) => v is infer R ? R : never, W4nReviewLiveState>
>;
export type _W4nReviewTombstoneGuardNarrows = Expect<
  Equal<typeof W4nReviewTombstoneGuard extends (v: unknown) => v is infer R ? R : never, W4nReviewTombstone>
>;
export type _W4nReviewEventGuardNarrows = Expect<
  Equal<typeof W4nReviewEventGuard extends (v: unknown) => v is infer R ? R : never, W4nReviewChangedEvent>
>;
export type _W4nReviewRequestGuardNarrows = Expect<
  Equal<typeof W4nReviewRequestGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetReviewItemSnapshotRequest>
>;
export type _W4nReviewResponseGuardNarrows = Expect<
  Equal<typeof W4nReviewResponseGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetReviewItemSnapshotResponse>
>;
// prettier-ignore
// @ts-expect-error — `aggregateVersion` is REQUIRED on review.item.changed (an event without it is not assignable)
export type _NegW4nReviewOmitsAggregateVersion = Expect<Assignable<Omit<neutral.ReviewItemChangedEvent, "aggregateVersion">, neutral.ReviewItemChangedEvent>>;
// prettier-ignore
// @ts-expect-error — a live state without its live fields is NOT a payload (`deleted: false` requires every live field)
export type _NegW4nReviewLiveWithoutFields = Expect<Assignable<{ userId: string; reviewItemId: string; deleted: false }, neutral.ReviewItemState>>;
// prettier-ignore
// @ts-expect-error — a tombstone is `deleted: true` only
export type _NegW4nReviewTombstoneDeletedFalse = Expect<Assignable<{ userId: string; reviewItemId: string; deleted: false }, neutral.ReviewItemTombstone>>;
// prettier-ignore
// @ts-expect-error — the live state carries NO timestamps
export type _NegW4nReviewLiveCreatedAt = Expect<Equal<keyof neutral.ReviewItemLiveState, keyof neutral.ReviewItemLiveState | "createdAt">>;
// prettier-ignore
// @ts-expect-error — the step domain is closed: 2 is not an SrStep
export type _NegW4nReviewStepUnknown = Expect<Assignable<2, neutral.ReviewItemLiveState["currentStep"]>>;

// --- W4-N: the Analytics insight projection source contract (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2) ----
// `insight.changed` v1 is an ORDERED-stream event (one per changed insight, `learner_insights`); the payload is
// EXACTLY ONE of a closed live state or a closed tombstone (`deleted: true` + the identity) — the W4-M exams pattern
// (W4-N §6). The generated TS renders the schema's `oneOf` as `(Live | Tombstone) & <flat union record>`, mutually
// assignable with the hand-written discriminated union. The snapshot carries live states only. The type / severity /
// status domains are EXACTLY the hand-written Analytics types.

export type _W4nInsightLiveState = Expect<Equal<W4nInsightLiveState, neutral.InsightLiveState>>;
export type _W4nInsightTombstone = Expect<Equal<W4nInsightTombstone, neutral.InsightTombstone>>;
export type _W4nInsightStateIsGenerated = Expect<Assignable<W4nInsightState, neutral.InsightState>>;
export type _W4nInsightGeneratedIsState = Expect<Assignable<neutral.InsightState, W4nInsightState>>;
export type _W4nInsightGeneratedOneOf = Expect<Equal<neutral.InsightState1, neutral.InsightLiveState | neutral.InsightTombstone>>;
export type _W4nInsightSnapshotRequest = Expect<Equal<W4nInsightSnapshotRequest, neutral.GetInsightSnapshotRequest>>;
export type _W4nInsightSnapshotResponse = Expect<Equal<W4nInsightSnapshotResponse, neutral.GetInsightSnapshotResponse>>;
export type _W4nInsightSnapshotFailureCode = Expect<Equal<W4nInsightSnapshotFailureCode, neutral.GetInsightSnapshotFailureCode>>;
export type _W4nInsightFailureCodesConst = Expect<Equal<(typeof W4nInsightFailureCodes)[number], neutral.GetInsightSnapshotFailureCode>>;
export type _W4nInsightType = Expect<Equal<LegacyInsightType, neutral.InsightType>>;
export type _W4nInsightSeverity = Expect<Equal<LegacyInsightSeverity, neutral.InsightSeverity>>;
export type _W4nInsightStatus = Expect<Equal<LegacyInsightStatus, neutral.InsightStatus>>;
export type _W4nInsightTypesConst = Expect<Equal<(typeof W4nInsightTypes)[number], neutral.InsightType>>;
export type _W4nInsightSeveritiesConst = Expect<Equal<(typeof W4nInsightSeverities)[number], neutral.InsightSeverity>>;
export type _W4nInsightStatusesConst = Expect<Equal<(typeof W4nInsightStatuses)[number], neutral.InsightStatus>>;
export type _W4nInsightChangedEventType = Expect<Equal<neutral.InsightChangedEvent["type"], "insight.changed">>;
export type _W4nInsightChangedAggregateType = Expect<Equal<neutral.InsightChangedEvent["aggregateType"], "learner_insights">>;
export type _W4nInsightChangedAggregateVersionRequired = Expect<Equal<neutral.InsightChangedEvent["aggregateVersion"], number>>;
export type _W4nInsightChangedPayload = Expect<Equal<neutral.InsightChangedEvent["payload"], neutral.InsightState>>;
export type _W4nInsightChangedEventIsEnriched = Expect<
  Assignable<neutral.InsightChangedEvent, LegacyEnrichedEventEnvelope<neutral.InsightState>>
>;
export type _W4nInsightHandWrittenEventIsGenerated = Expect<Assignable<W4nInsightChangedEvent, neutral.InsightChangedEvent>>;
export type _W4nInsightLiveStateKeys = Expect<
  Equal<
    keyof neutral.InsightLiveState,
    "userId" | "insightId" | "deleted" | "type" | "severity" | "status" | "title" | "body" | "subjectId" | "topicId" | "createdAt"
  >
>;
export type _W4nInsightTombstoneKeys = Expect<Equal<keyof neutral.InsightTombstone, "userId" | "insightId" | "deleted">>;
export type _W4nInsightLiveDeletedFalse = Expect<Equal<neutral.InsightLiveState["deleted"], false>>;
export type _W4nInsightTombstoneDeletedTrue = Expect<Equal<neutral.InsightTombstone["deleted"], true>>;
export type _W4nInsightSnapshotItemIsLive = Expect<Equal<neutral.GetInsightSnapshotResponse["insights"], neutral.InsightLiveState[]>>;
export type _W4nInsightStateGuardNarrows = Expect<
  Equal<typeof W4nInsightStateGuard extends (v: unknown) => v is infer R ? R : never, W4nInsightState>
>;
export type _W4nInsightLiveGuardNarrows = Expect<
  Equal<typeof W4nInsightLiveStateGuard extends (v: unknown) => v is infer R ? R : never, W4nInsightLiveState>
>;
export type _W4nInsightTombstoneGuardNarrows = Expect<
  Equal<typeof W4nInsightTombstoneGuard extends (v: unknown) => v is infer R ? R : never, W4nInsightTombstone>
>;
export type _W4nInsightEventGuardNarrows = Expect<
  Equal<typeof W4nInsightEventGuard extends (v: unknown) => v is infer R ? R : never, W4nInsightChangedEvent>
>;
export type _W4nInsightRequestGuardNarrows = Expect<
  Equal<typeof W4nInsightRequestGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetInsightSnapshotRequest>
>;
export type _W4nInsightResponseGuardNarrows = Expect<
  Equal<typeof W4nInsightResponseGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetInsightSnapshotResponse>
>;
// prettier-ignore
// @ts-expect-error — `aggregateVersion` is REQUIRED on insight.changed (an event without it is not assignable)
export type _NegW4nInsightOmitsAggregateVersion = Expect<Assignable<Omit<neutral.InsightChangedEvent, "aggregateVersion">, neutral.InsightChangedEvent>>;
// prettier-ignore
// @ts-expect-error — the live insight state carries NO rule key
export type _NegW4nInsightRuleKey = Expect<Equal<keyof neutral.InsightLiveState, keyof neutral.InsightLiveState | "ruleKey">>;
// prettier-ignore
// @ts-expect-error — the live insight state carries NO dedupe key
export type _NegW4nInsightDedupeKey = Expect<Equal<keyof neutral.InsightLiveState, keyof neutral.InsightLiveState | "dedupeKey">>;
// prettier-ignore
// @ts-expect-error — the live insight state carries NO updatedAt
export type _NegW4nInsightUpdatedAt = Expect<Equal<keyof neutral.InsightLiveState, keyof neutral.InsightLiveState | "updatedAt">>;
// prettier-ignore
// @ts-expect-error — a live state without its live fields is NOT a payload (`deleted: false` requires every live field)
export type _NegW4nInsightLiveWithoutFields = Expect<Assignable<{ userId: string; insightId: string; deleted: false }, neutral.InsightState>>;
// prettier-ignore
// @ts-expect-error — a tombstone is `deleted: true` only
export type _NegW4nInsightTombstoneDeletedFalse = Expect<Assignable<{ userId: string; insightId: string; deleted: false }, neutral.InsightTombstone>>;
// prettier-ignore
// @ts-expect-error — the tombstone carries NO live field (no title)
export type _NegW4nInsightTombstoneTitle = Expect<Equal<keyof neutral.InsightTombstone, keyof neutral.InsightTombstone | "title">>;
// prettier-ignore
// @ts-expect-error — the severity domain is closed
export type _NegW4nInsightSeverityUnknown = Expect<Assignable<"acil", neutral.InsightSeverity>>;

// --- W4-O: readApi.getLearnerHome v1 (LearnerHome read model) ----------------------------------------------------------
// The value objects, the freshness entry, the request and the enums are EXACTLY the generated types. A tile is
// `{ status: 'ready', value } | { status: 'warming' }`; the generated tile is `(LearnerHomeReadyTile |
// LearnerHomeWarmingTile) & { status; value? }`: the hand-written tile is assignable to it (checked on 1-tuples —
// `Assignable` distributes over a union `Sub`), and its `value` minus the optional-property `undefined` and its
// `status` are exactly the hand-written ones (the reverse assignment fails only on that `undefined`). Where json-schema-to-typescript
// renders a small `maxItems` as a tuple (the at-risk list, <= 3; `sources`, exactly 5) the hand-written array type is
// the documented compatible SUPERTYPE: generated -> hand-written is assignable, and the predicates enforce the bound.
export type _W4oTask = Expect<Equal<W4oTask, neutral.LearnerHomeTask>>;
export type _W4oAtRiskTopic = Expect<Equal<W4oAtRiskTopic, neutral.LearnerHomeAtRiskTopic>>;
export type _W4oActiveInsight = Expect<Equal<W4oActiveInsight, neutral.LearnerHomeActiveInsight>>;
export type _W4oProgramStart = Expect<Equal<W4oProgramStart, neutral.LearnerHomeProgramStart>>;
export type _W4oWeekSummary = Expect<Equal<W4oWeekSummary, neutral.LearnerHomeWeekSummary>>;
export type _W4oExamTrend = Expect<Equal<W4oExamTrend, neutral.LearnerHomeExamTrend>>;
export type _W4oSourceFreshness = Expect<Equal<W4oSourceFreshness, neutral.LearnerHomeSourceFreshness>>;
export type _W4oRequest = Expect<Equal<W4oRequest, neutral.GetLearnerHomeRequest>>;
export type _W4oSourceNames = Expect<Equal<(typeof W4oSourceNames)[number], neutral.LearnerHomeSourceName>>;
export type _W4oStreamStates = Expect<Equal<(typeof W4oStreamStates)[number], neutral.LearnerHomeStreamState>>;
export type _W4oTileStatuses = Expect<Equal<(typeof W4oTileStatuses)[number], neutral.LearnerHomeTileStatus>>;
export type _W4oTileKeys = Expect<Equal<keyof W4oTiles, keyof neutral.LearnerHomeTiles>>;
export type _W4oTodayTasksTile = Expect<Assignable<[W4oTile<W4oTileValues["todayTasks"]>], [neutral.LearnerHomeTodayTasksTile]>>;
export type _W4oTodayTasksTileValue = Expect<Equal<Exclude<neutral.LearnerHomeTodayTasksTile["value"], undefined>, W4oTileValues["todayTasks"]>>;
export type _W4oTodayTasksTileStatus = Expect<Equal<neutral.LearnerHomeTodayTasksTile["status"], "ready" | "warming">>;
export type _W4oProgramStartTile = Expect<Assignable<[W4oTile<W4oTileValues["programStart"]>], [neutral.LearnerHomeProgramStartTile]>>;
export type _W4oProgramStartTileValue = Expect<Equal<Exclude<neutral.LearnerHomeProgramStartTile["value"], undefined>, W4oTileValues["programStart"]>>;
export type _W4oProgramStartTileStatus = Expect<Equal<neutral.LearnerHomeProgramStartTile["status"], "ready" | "warming">>;
export type _W4oWeekSummaryTile = Expect<Assignable<[W4oTile<W4oTileValues["weekSummary"]>], [neutral.LearnerHomeWeekSummaryTile]>>;
export type _W4oWeekSummaryTileValue = Expect<Equal<Exclude<neutral.LearnerHomeWeekSummaryTile["value"], undefined>, W4oTileValues["weekSummary"]>>;
export type _W4oWeekSummaryTileStatus = Expect<Equal<neutral.LearnerHomeWeekSummaryTile["status"], "ready" | "warming">>;
export type _W4oAtRiskTopicsTileValue = Expect<Assignable<[Exclude<neutral.LearnerHomeAtRiskTopicsTile["value"], undefined>], [W4oTileValues["atRiskTopics"]]>>;
export type _W4oAtRiskTopicsTileStatus = Expect<Equal<neutral.LearnerHomeAtRiskTopicsTile["status"], "ready" | "warming">>;
export type _W4oReviewQueueCountTile = Expect<Assignable<[W4oTile<W4oTileValues["reviewQueueCount"]>], [neutral.LearnerHomeReviewQueueCountTile]>>;
export type _W4oReviewQueueCountTileValue = Expect<Equal<Exclude<neutral.LearnerHomeReviewQueueCountTile["value"], undefined>, W4oTileValues["reviewQueueCount"]>>;
export type _W4oReviewQueueCountTileStatus = Expect<Equal<neutral.LearnerHomeReviewQueueCountTile["status"], "ready" | "warming">>;
export type _W4oExamTrendTile = Expect<Assignable<[W4oTile<W4oTileValues["examTrend"]>], [neutral.LearnerHomeExamTrendTile]>>;
export type _W4oExamTrendTileValue = Expect<Equal<Exclude<neutral.LearnerHomeExamTrendTile["value"], undefined>, W4oTileValues["examTrend"]>>;
export type _W4oExamTrendTileStatus = Expect<Equal<neutral.LearnerHomeExamTrendTile["status"], "ready" | "warming">>;
export type _W4oActiveInsightTile = Expect<Assignable<[W4oTile<W4oTileValues["activeInsight"]>], [neutral.LearnerHomeActiveInsightTile]>>;
export type _W4oActiveInsightTileValue = Expect<Equal<Exclude<neutral.LearnerHomeActiveInsightTile["value"], undefined>, W4oTileValues["activeInsight"]>>;
export type _W4oActiveInsightTileStatus = Expect<Equal<neutral.LearnerHomeActiveInsightTile["status"], "ready" | "warming">>;
export type _W4oDisciplineScoreTile = Expect<Assignable<[W4oTile<W4oTileValues["disciplineScore"]>], [neutral.LearnerHomeDisciplineScoreTile]>>;
export type _W4oDisciplineScoreTileValue = Expect<Equal<Exclude<neutral.LearnerHomeDisciplineScoreTile["value"], undefined>, W4oTileValues["disciplineScore"]>>;
export type _W4oDisciplineScoreTileStatus = Expect<Equal<neutral.LearnerHomeDisciplineScoreTile["status"], "ready" | "warming">>;
export type _W4oStreakTile = Expect<Assignable<[W4oTile<W4oTileValues["streak"]>], [neutral.LearnerHomeStreakTile]>>;
export type _W4oStreakTileValue = Expect<Equal<Exclude<neutral.LearnerHomeStreakTile["value"], undefined>, W4oTileValues["streak"]>>;
export type _W4oStreakTileStatus = Expect<Equal<neutral.LearnerHomeStreakTile["status"], "ready" | "warming">>;
export type _W4oResponseSources = Expect<Equal<neutral.GetLearnerHomeResponse["sources"][number], W4oSourceFreshness>>;
export type _W4oResponseSourcesBack = Expect<Assignable<[neutral.GetLearnerHomeResponse["sources"]], [W4oResponse["sources"]]>>;
export type _W4oResponseScalars = Expect<Equal<Omit<W4oResponse, "sources" | "tiles">, Omit<neutral.GetLearnerHomeResponse, "sources" | "tiles">>>;
export type _W4oRequestGuardNarrows = Expect<
  Equal<typeof W4oRequestGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetLearnerHomeRequest>
>;
export type _W4oResponseGuardNarrows = Expect<Equal<typeof W4oResponseGuard extends (v: unknown) => v is infer R ? R : never, W4oResponse>>;
// prettier-ignore
// @ts-expect-error — a `ready` tile without its value is NOT a tile
export type _NegW4oReadyWithoutValue = Expect<Assignable<{ status: "ready" }, neutral.LearnerHomeStreakTile>>;
// prettier-ignore
// @ts-expect-error — the streak value is a number, never a string
export type _NegW4oStreakString = Expect<Assignable<{ status: "ready"; value: string }, neutral.LearnerHomeStreakTile>>;
// prettier-ignore
// @ts-expect-error — the response always names the Preparation key (null while unresolved)
export type _NegW4oResponseWithoutPreparation = Expect<Assignable<Omit<neutral.GetLearnerHomeResponse, "preparationId">, neutral.GetLearnerHomeResponse>>;
// prettier-ignore
// @ts-expect-error — the request carries no Preparation selector (read-api resolves it)
export type _NegW4oRequestPreparation = Expect<Equal<keyof neutral.GetLearnerHomeRequest, keyof neutral.GetLearnerHomeRequest | "preparationId">>;
// prettier-ignore
// @ts-expect-error — the at-risk topic carries NO display label (the BFF renders it from the topic key)
export type _NegW4oAtRiskLabel = Expect<Equal<keyof neutral.LearnerHomeAtRiskTopic, keyof neutral.LearnerHomeAtRiskTopic | "label">>;

// --- W3-N1: the legacy learner-state EVIDENCE contract (MIGRATION_ROADMAP §M13.4) -----------------------------------
// EVIDENCE, NOT DATA. A learner entry carries exactly the learner id and dataset labels — never a row, a count or a
// timestamp; the request names no learner (it enumerates); the dataset vocabulary is exactly the Spring
// `LegacyLearnerStateDataset` enum and the runtime constants are typed by the GENERATED contract.
import type {
  LEGACY_LEARNER_STATE_DATASETS as W3n1Datasets,
  LEGACY_LEARNER_STATE_OWNERS as W3n1Owners,
  isGetLegacyLearnerStateEvidenceRequest as W3n1RequestGuard,
  isGetLegacyLearnerStateEvidenceResponse as W3n1ResponseGuard,
} from "./legacy-learner-state-evidence.js";

export type _W3n1RequestKeys = Expect<Equal<keyof neutral.GetLegacyLearnerStateEvidenceRequest, "afterUserId" | "limit">>;
export type _W3n1ResponseKeys = Expect<Equal<keyof neutral.GetLegacyLearnerStateEvidenceResponse, "owner" | "learners" | "nextAfterUserId">>;
export type _W3n1EvidenceKeys = Expect<Equal<keyof neutral.LegacyLearnerStateEvidence, "userId" | "datasets">>;
export type _W3n1Owners = Expect<Equal<neutral.LegacyLearnerStateOwner, "progress" | "planner" | "assessment">>;
export type _W3n1DatasetsMatchGenerated = Expect<Equal<(typeof W3n1Datasets)[number], neutral.LegacyLearnerStateDataset>>;
export type _W3n1OwnersMatchGenerated = Expect<Equal<(typeof W3n1Owners)[number], neutral.LegacyLearnerStateOwner>>;
export type _W3n1RequestGuardNarrows = Expect<
  Equal<typeof W3n1RequestGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetLegacyLearnerStateEvidenceRequest>
>;
export type _W3n1ResponseGuardNarrows = Expect<
  Equal<typeof W3n1ResponseGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetLegacyLearnerStateEvidenceResponse>
>;
// prettier-ignore
// @ts-expect-error — a learner entry carries NO row count (evidence, not data): the key set would differ
export type _NegW3n1EvidenceCount = Expect<Equal<keyof neutral.LegacyLearnerStateEvidence, keyof neutral.LegacyLearnerStateEvidence | "rowCount">>;
// prettier-ignore
// @ts-expect-error — the request names NO learner: a `userId` key would change the key set
export type _NegW3n1RequestUser = Expect<Equal<keyof neutral.GetLegacyLearnerStateEvidenceRequest, keyof neutral.GetLegacyLearnerStateEvidenceRequest | "userId">>;
// prettier-ignore
// @ts-expect-error — `PROFILES` is not learner-state evidence (an account is not a learner)
export type _NegW3n1ProfilesDataset = Expect<Assignable<"PROFILES", neutral.LegacyLearnerStateDataset>>;

// --- W3-N2: the selected-Preparation runtime guards are typed by the GENERATED contract ---------------------------
import type {
  PREPARATION_ORIGINS as W3n2Origins,
  SELECTED_PREPARATION_FAILURE_CODES as W3n2FailureCodes,
  isGetSelectedPreparationResponse as W3n2ResponseGuard,
  isPreparation as W3n2PreparationGuard,
} from "./selected-preparation.js";

export type _W3n2OriginsMatchGenerated = Expect<Equal<(typeof W3n2Origins)[number], neutral.PreparationOrigin>>;
export type _W3n2FailureCodesMatchGenerated = Expect<Equal<(typeof W3n2FailureCodes)[number], neutral.GetSelectedPreparationFailureCode>>;
export type _W3n2ResponseGuardNarrows = Expect<
  Equal<typeof W3n2ResponseGuard extends (v: unknown) => v is infer R ? R : never, neutral.GetSelectedPreparationResponse>
>;
export type _W3n2PreparationGuardNarrows = Expect<Equal<typeof W3n2PreparationGuard extends (v: unknown) => v is infer R ? R : never, neutral.Preparation>>;

// --- W5-C: Knowledge Engine contracts (WAVE5_EXECUTION_BRIEF §4 "W5-C") -------------------------------------------------
// The runtime vocabularies are typed by the GENERATED enums (and pinned to the Core single sources by the contract test);
// the guards narrow to the generated shapes; the four published bodies are exactly the generated closed bodies, and the
// role-free / body-free / timestamp-free invariants are locked at the type level.
import type {
  KE_ARTIFACT_KINDS as W5cArtifactKinds,
  KE_AUTHORING_OPS as W5cOps,
  KE_AUTHORING_SNAPSHOT_FAILURE_CODES as W5cSnapshotFailureCodes,
  KE_AUTHORING_TABLE_KEY_COLUMNS as W5cTableKeys,
  KE_BLOCK_PLANES as W5cBlockPlanes,
  KE_CONCEPT_LIFECYCLE_OPS as W5cConceptLifecycleOps,
  KE_CONCEPT_USABILITY_FAILURE_CODES as W5cUsabilityFailureCodes,
  KE_CONCEPT_USABILITY_VERDICTS as W5cVerdicts,
  KE_CONTENT_VERSION_ORIGINS as W5cOrigins,
  KE_LEGACY_FACT_FAILURE_CODES as W5cFactFailureCodes,
  KE_PUBLISHED_AT_SOURCES as W5cPublishedAtSources,
  KE_RESOLUTION_MODES as W5cResolutionModes,
  KE_REVIEW_OUTCOMES as W5cReviewOutcomes,
  KE_RFC_STAGES as W5cRfcStages,
  KE_ROLES as W5cRoles,
  KE_STATUSES as W5cStatuses,
  KE_SUBJECTS as W5cSubjects,
  KE_VALIDATION_RESULT_KINDS as W5cValidationResultKinds,
  KE_VOLATILITY_TIERS as W5cVolatilityTiers,
  KePublishedBody as W5cPublishedBody,
  isKeGetAuthoringSnapshotRequest as W5cSnapshotRequestGuard,
  isKeGetAuthoringSnapshotResponse as W5cSnapshotResponseGuard,
  isKeGetConceptUsabilityRequest as W5cUsabilityRequestGuard,
  isKeGetConceptUsabilityResponse as W5cUsabilityResponseGuard,
  isKePublishedArtifactBody as W5cBodyGuard,
  validateKeContentVersionPublishedEvent as W5cPublishedEventGuard,
  validateKeLegacyMutationRecordedEvent as W5cFactGuard,
} from "./knowledge-engine-contracts.js";

type W5cGuarded<G> = G extends (v: unknown) => v is infer R ? R : never;

export type _W5cStatuses = Expect<Equal<(typeof W5cStatuses)[number], neutral.KeStatus>>;
export type _W5cSubjects = Expect<Equal<(typeof W5cSubjects)[number], neutral.KeSubject>>;
export type _W5cVolatilityTiers = Expect<Equal<(typeof W5cVolatilityTiers)[number], neutral.KeVolatilityTier>>;
export type _W5cResolutionModes = Expect<Equal<(typeof W5cResolutionModes)[number], neutral.KeResolutionMode>>;
export type _W5cBlockPlanes = Expect<Equal<(typeof W5cBlockPlanes)[number], neutral.KeBlockPlane>>;
export type _W5cReviewOutcomes = Expect<Equal<(typeof W5cReviewOutcomes)[number], neutral.KeReviewOutcome>>;
export type _W5cValidationResultKinds = Expect<Equal<(typeof W5cValidationResultKinds)[number], neutral.KeValidationResultKind>>;
export type _W5cConceptLifecycleOps = Expect<Equal<(typeof W5cConceptLifecycleOps)[number], neutral.KeConceptLifecycleOp>>;
export type _W5cRfcStages = Expect<Equal<(typeof W5cRfcStages)[number], neutral.KeRfcStage>>;
export type _W5cRoles = Expect<Equal<(typeof W5cRoles)[number], neutral.KeRole>>;
export type _W5cArtifactKinds = Expect<Equal<(typeof W5cArtifactKinds)[number], neutral.KeArtifactKind>>;
export type _W5cOrigins = Expect<Equal<(typeof W5cOrigins)[number], neutral.KeContentVersionOrigin>>;
export type _W5cPublishedAtSources = Expect<Equal<(typeof W5cPublishedAtSources)[number], neutral.KePublishedAtSource>>;
export type _W5cOps = Expect<Equal<(typeof W5cOps)[number], neutral.KeAuthoringOp>>;
export type _W5cTables = Expect<Equal<keyof typeof W5cTableKeys, neutral.KeAuthoringTable>>;
export type _W5cFactFailureCodes = Expect<Equal<(typeof W5cFactFailureCodes)[number], neutral.KeLegacyFactFailureCode>>;
export type _W5cSnapshotFailureCodes = Expect<Equal<(typeof W5cSnapshotFailureCodes)[number], neutral.KeAuthoringSnapshotFailureCode>>;
export type _W5cVerdicts = Expect<Equal<(typeof W5cVerdicts)[number], neutral.KeConceptUsabilityVerdict>>;
export type _W5cUsabilityFailureCodes = Expect<Equal<(typeof W5cUsabilityFailureCodes)[number], neutral.KeConceptUsabilityFailureCode>>;
export type _W5cBodyKinds = Expect<Equal<W5cPublishedBody["kind"], neutral.KeArtifactKind>>;
export type _W5cBodyIsGeneratedUnion = Expect<Equal<W5cPublishedBody, neutral.KePublishedArtifactBody1>>;
export type _W5cConceptKeys = Expect<
  Equal<keyof neutral.KePublishedConceptBody, "kind" | "artifactId" | "canonicalName" | "shortDefinition" | "subject" | "aliases" | "redirectToConceptId">
>;
export type _W5cFactNodeKeys = Expect<Equal<keyof neutral.KePublishedFactNodeBody, "kind" | "artifactId" | "conceptId" | "volatilityTier" | "version" | "canonicalValue">>;
export type _W5cPageKeys = Expect<Equal<keyof neutral.KePublishedPageBody, "kind" | "artifactId" | "scope" | "learningObjectiveIds" | "blocks">>;
export type _W5cBlockQuizNullable = Expect<Equal<neutral.KePublishedBlockBody["quizAssessmentBlockIds"], string[] | null>>;
export type _W5cBlockBodyOpen = Expect<Equal<neutral.KePublishedBlockBody["body"], unknown>>;
export type _W5cBodyGuardNarrows = Expect<Equal<W5cGuarded<typeof W5cBodyGuard>, W5cPublishedBody>>;
export type _W5cFactGuardNarrows = Expect<Equal<W5cGuarded<typeof W5cFactGuard>, neutral.KeLegacyMutationRecordedEvent>>;
export type _W5cPublishedGuardNarrows = Expect<Equal<W5cGuarded<typeof W5cPublishedEventGuard>, neutral.KeContentVersionPublishedEvent>>;
export type _W5cSnapshotRequestGuardNarrows = Expect<Equal<W5cGuarded<typeof W5cSnapshotRequestGuard>, neutral.KeGetAuthoringSnapshotRequest>>;
export type _W5cSnapshotResponseGuardNarrows = Expect<Equal<W5cGuarded<typeof W5cSnapshotResponseGuard>, neutral.KeGetAuthoringSnapshotResponse>>;
export type _W5cUsabilityRequestGuardNarrows = Expect<Equal<W5cGuarded<typeof W5cUsabilityRequestGuard>, neutral.KeGetConceptUsabilityRequest>>;
export type _W5cUsabilityResponseGuardNarrows = Expect<Equal<W5cGuarded<typeof W5cUsabilityResponseGuard>, neutral.KeGetConceptUsabilityResponse>>;
export type _W5cFactAggregate = Expect<Equal<neutral.KeLegacyMutationRecordedEvent["aggregateId"], "global">>;
export type _W5cFactProducer = Expect<Equal<neutral.KeLegacyMutationRecordedEvent["producer"], string & "kpss-core">>;
// prettier-ignore
// @ts-expect-error — the ContentVersion payload carries NO body (identity + hash only, brief C12)
export type _NegW5cPublishedBody = Expect<Equal<keyof neutral.KeContentVersionPublishedPayload, keyof neutral.KeContentVersionPublishedPayload | "body">>;
// prettier-ignore
// @ts-expect-error — a published body carries no timestamp (the hash never depends on a clock)
export type _NegW5cBodyTimestamp = Expect<Equal<keyof neutral.KePublishedFactNodeBody, keyof neutral.KePublishedFactNodeBody | "createdAt">>;
// prettier-ignore
// @ts-expect-error — `submit_for_review` is not an op (it is lifecycle.transition draft→review, brief C6)
export type _NegW5cSubmitForReview = Expect<Assignable<"block.submit_for_review", neutral.KeAuthoringOp>>;
// prettier-ignore
// @ts-expect-error — the actor role is the closed KE role set, never a free string
export type _NegW5cActorRole = Expect<Assignable<string, neutral.KeLegacyMutationActor["role"]>>;

// --- W5-L: Question Bank authoring contracts (WAVE5_EXECUTION_BRIEF §4 "W5-L") ----------------------------------------
// The runtime vocabularies are typed by the GENERATED enums (and pinned to the V017 CHECK lists by the contract test);
// the guards narrow to the generated shapes; the published event payload and the content-hash body are exactly the
// generated closed objects, and their answer-key-free / text-free invariants are locked at the type level.
import type {
  QUESTION_BANK_COMMAND_FAILURE_CODES as W5lFailureCodes,
  QUESTION_BANK_DIFFICULTIES as W5lDifficulties,
  QUESTION_BANK_QUESTION_ORIGINS as W5lOrigins,
  QUESTION_BANK_RATIONALE_RELEASE_POLICIES as W5lPolicies,
  QUESTION_BANK_REVIEW_OUTCOMES as W5lOutcomes,
  QUESTION_BANK_STATUSES as W5lStatuses,
  QUESTION_BANK_SUBJECTS as W5lSubjects,
  isQuestionBankCreateQuestionRequest as W5lCreateGuard,
  isQuestionBankDraft as W5lDraftGuard,
  isQuestionBankPublishQuestionRequest as W5lPublishGuard,
  isQuestionBankPublishQuestionResponse as W5lPublishResponseGuard,
  isQuestionBankPublishedQuestionBody as W5lBodyGuard,
  isQuestionBankReviewQuestionRequest as W5lReviewGuard,
  isQuestionBankReviseQuestionRequest as W5lReviseGuard,
  isQuestionBankSubmitQuestionForReviewRequest as W5lSubmitGuard,
  validateQuestionBankQuestionVersionPublishedEvent as W5lEventGuard,
} from "./question-bank-contracts.js";

type W5lGuarded<G> = G extends (v: unknown) => v is infer R ? R : never;

export type _W5lSubjects = Expect<Equal<(typeof W5lSubjects)[number], neutral.QuestionBankSubject>>;
export type _W5lStatuses = Expect<Equal<(typeof W5lStatuses)[number], neutral.QuestionBankStatus>>;
export type _W5lDifficulties = Expect<Equal<(typeof W5lDifficulties)[number], neutral.QuestionBankDifficulty>>;
export type _W5lPolicies = Expect<Equal<(typeof W5lPolicies)[number], neutral.QuestionBankRationaleReleasePolicy>>;
export type _W5lOutcomes = Expect<Equal<(typeof W5lOutcomes)[number], neutral.QuestionBankReviewOutcome>>;
export type _W5lOrigins = Expect<Equal<(typeof W5lOrigins)[number], neutral.QuestionBankQuestionOrigin>>;
export type _W5lFailureCodes = Expect<Equal<(typeof W5lFailureCodes)[number], neutral.QuestionBankCommandFailureCode>>;
export type _W5lDraftGuardNarrows = Expect<Equal<W5lGuarded<typeof W5lDraftGuard>, neutral.QuestionBankDraft>>;
export type _W5lCreateGuardNarrows = Expect<Equal<W5lGuarded<typeof W5lCreateGuard>, neutral.QuestionBankCreateQuestionRequest>>;
export type _W5lReviseGuardNarrows = Expect<Equal<W5lGuarded<typeof W5lReviseGuard>, neutral.QuestionBankReviseQuestionRequest>>;
export type _W5lSubmitGuardNarrows = Expect<Equal<W5lGuarded<typeof W5lSubmitGuard>, neutral.QuestionBankSubmitQuestionForReviewRequest>>;
export type _W5lReviewGuardNarrows = Expect<Equal<W5lGuarded<typeof W5lReviewGuard>, neutral.QuestionBankReviewQuestionRequest>>;
export type _W5lPublishGuardNarrows = Expect<Equal<W5lGuarded<typeof W5lPublishGuard>, neutral.QuestionBankPublishQuestionRequest>>;
export type _W5lPublishResponseGuardNarrows = Expect<Equal<W5lGuarded<typeof W5lPublishResponseGuard>, neutral.QuestionBankPublishQuestionResponse>>;
export type _W5lBodyGuardNarrows = Expect<Equal<W5lGuarded<typeof W5lBodyGuard>, neutral.QuestionBankPublishedQuestionBody>>;
export type _W5lEventGuardNarrows = Expect<Equal<W5lGuarded<typeof W5lEventGuard>, neutral.QuestionBankQuestionVersionPublishedEvent>>;
export type _W5lPayloadKeys = Expect<
  Equal<
    keyof neutral.QuestionBankQuestionVersionPublishedPayload,
    | "questionVersionId"
    | "questionId"
    | "publishSequence"
    | "origin"
    | "subject"
    | "difficulty"
    | "conceptIds"
    | "optionIds"
    | "examMappings"
    | "rationaleReleasePolicy"
    | "contentHash"
    | "publishedAt"
  >
>;
export type _W5lBodyKeys = Expect<
  Equal<
    keyof neutral.QuestionBankPublishedQuestionBody,
    "questionId" | "subject" | "stem" | "options" | "difficulty" | "conceptIds" | "rationaleReleasePolicy" | "releasedRationale"
  >
>;
export type _W5lPublishedOptionKeys = Expect<Equal<keyof neutral.QuestionBankPublishedOption, "id" | "text">>;
export type _W5lExamMappingKeys = Expect<Equal<keyof neutral.QuestionBankExamMapping, "examVersionId" | "curriculumSubjectId">>;
export type _W5lDifficultyNullable = Expect<Equal<neutral.QuestionBankQuestionVersionPublishedPayload["difficulty"], neutral.QuestionBankDifficulty | null>>;
export type _W5lEventAggregate = Expect<Equal<neutral.QuestionBankQuestionVersionPublishedEvent["aggregateType"], "question_bank_question">>;
// prettier-ignore
// @ts-expect-error — the published event payload carries NO answer key (C16)
export type _NegW5lPayloadAnswerKey = Expect<Equal<keyof neutral.QuestionBankQuestionVersionPublishedPayload, keyof neutral.QuestionBankQuestionVersionPublishedPayload | "correctOptionId">>;
// prettier-ignore
// @ts-expect-error — the published event payload carries NO stem / option text (identity + learner-safe ids only)
export type _NegW5lPayloadStem = Expect<Equal<keyof neutral.QuestionBankQuestionVersionPublishedPayload, keyof neutral.QuestionBankQuestionVersionPublishedPayload | "stem">>;
// prettier-ignore
// @ts-expect-error — a published option carries NO correctness marker
export type _NegW5lOptionCorrect = Expect<Equal<keyof neutral.QuestionBankPublishedOption, keyof neutral.QuestionBankPublishedOption | "correct">>;
// prettier-ignore
// @ts-expect-error — the review outcome is the closed KE review vocabulary, never a free string
export type _NegW5lOutcome = Expect<Assignable<string, neutral.QuestionBankReviewOutcome>>;

// --- W5-M: question delivery artifacts + KE assessment learner projection (WAVE5_EXECUTION_BRIEF §4 "W5-M") ----------
// The guards narrow to the generated shapes; the two learner artifacts and the KE projection are exactly the generated
// CLOSED objects, and their answer-key-free invariants are locked at the type level (brief C16). The grading artifact is
// the secure plane: it DOES carry the answer key.
import type {
  KE_ASSESSMENT_LEARNER_EDGE_TYPES as W5mEdgeTypes,
  deriveQuestionArtifacts as W5mDerive,
  isAttemptServingQuestionSnapshot as W5mSnapshotGuard,
  isKeAssessmentLearnerProjection as W5mProjectionGuard,
  isLearnerQuestionArtifact as W5mLearnerGuard,
  isSecureGradingArtifact as W5mGradingGuard,
  projectKeAssessmentForLearner as W5mProject,
} from "./question-delivery.js";

export type _W5mEdgeTypes = Expect<Equal<(typeof W5mEdgeTypes)[number], neutral.KeAssessmentLearnerEdgeType>>;
export type _W5mLearnerGuardNarrows = Expect<Equal<W5lGuarded<typeof W5mLearnerGuard>, neutral.LearnerQuestionArtifact>>;
export type _W5mSnapshotGuardNarrows = Expect<Equal<W5lGuarded<typeof W5mSnapshotGuard>, neutral.AttemptServingQuestionSnapshot>>;
export type _W5mGradingGuardNarrows = Expect<Equal<W5lGuarded<typeof W5mGradingGuard>, neutral.SecureGradingArtifact>>;
export type _W5mProjectionGuardNarrows = Expect<Equal<W5lGuarded<typeof W5mProjectionGuard>, neutral.KeAssessmentLearnerProjection>>;
export type _W5mDeriveLearner = Expect<Equal<ReturnType<typeof W5mDerive>["learner"], neutral.LearnerQuestionArtifact>>;
export type _W5mDeriveSnapshot = Expect<Equal<ReturnType<typeof W5mDerive>["attemptSnapshot"], neutral.AttemptServingQuestionSnapshot>>;
export type _W5mDeriveGrading = Expect<Equal<ReturnType<typeof W5mDerive>["grading"], neutral.SecureGradingArtifact>>;
export type _W5mProjectReturns = Expect<Equal<ReturnType<typeof W5mProject>, neutral.KeAssessmentLearnerProjection>>;
export type _W5mLearnerKeys = Expect<
  Equal<keyof neutral.LearnerQuestionArtifact, "questionVersionId" | "subject" | "stem" | "options" | "difficulty" | "conceptIds" | "releasedRationale">
>;
export type _W5mSnapshotKeys = Expect<
  Equal<
    keyof neutral.AttemptServingQuestionSnapshot,
    "questionVersionId" | "questionId" | "publishSequence" | "contentHash" | "subject" | "stem" | "options" | "difficulty" | "conceptIds" | "rationaleReleasePolicy"
  >
>;
export type _W5mProjectionKeys = Expect<
  Equal<keyof neutral.KeAssessmentLearnerProjection, "blockId" | "blockType" | "version" | "stem" | "options" | "measuredLo" | "difficulty" | "edges">
>;
export type _W5mProjectionOptionKeys = Expect<Equal<keyof neutral.KeAssessmentLearnerOption, "text">>;
export type _W5mLearnerOptions = Expect<Equal<neutral.LearnerQuestionArtifact["options"], neutral.QuestionBankPublishedOption[]>>;
export type _W5mGradingAnswerKey = Expect<Equal<keyof neutral.SecureGradingAnswerKey, "correctOptionId">>;
// prettier-ignore
// @ts-expect-error — the learner artifact carries NO answer key (C16)
export type _NegW5mLearnerAnswerKey = Expect<Equal<keyof neutral.LearnerQuestionArtifact, keyof neutral.LearnerQuestionArtifact | "answerKey">>;
// prettier-ignore
// @ts-expect-error — the learner artifact carries NO unreleased rationale (T7)
export type _NegW5mLearnerUnreleased = Expect<Equal<keyof neutral.LearnerQuestionArtifact, keyof neutral.LearnerQuestionArtifact | "unreleasedRationale">>;
// prettier-ignore
// @ts-expect-error — the attempt snapshot carries NO correct option id
export type _NegW5mSnapshotCorrect = Expect<Equal<keyof neutral.AttemptServingQuestionSnapshot, keyof neutral.AttemptServingQuestionSnapshot | "correctOptionId">>;
// prettier-ignore
// @ts-expect-error — the attempt snapshot carries NO rubric
export type _NegW5mSnapshotRubric = Expect<Equal<keyof neutral.AttemptServingQuestionSnapshot, keyof neutral.AttemptServingQuestionSnapshot | "rubric">>;
// prettier-ignore
// @ts-expect-error — the KE projection carries NO correct_answer
export type _NegW5mProjectionCorrect = Expect<Equal<keyof neutral.KeAssessmentLearnerProjection, keyof neutral.KeAssessmentLearnerProjection | "correct_answer">>;
// prettier-ignore
// @ts-expect-error — a projected option carries NO correctness marker
export type _NegW5mProjectionOptionCorrect = Expect<Equal<keyof neutral.KeAssessmentLearnerOption, keyof neutral.KeAssessmentLearnerOption | "is_correct">>;
// prettier-ignore
// @ts-expect-error — a misconception edge never survives the learner projection
export type _NegW5mProjectionMisconception = Expect<Assignable<"misconception", neutral.KeAssessmentLearnerEdgeType>>;

// --- W6-C: content-delivery generation store + owner-fetch publication reads (WAVE6_EXECUTION_BRIEF §4 "W6-C") --------
// The predicates narrow to the generated shapes; the runtime vocabularies equal the generated unions; the learner-facing
// delivery shapes carry no answer key at the type level (C16 scoping extended by W6-C). The secure game pool is the
// server-only exemption: it DOES carry `correct`.
import type {
  DELIVERY_ARTIFACT_KINDS as W6cKinds,
  DELIVERY_ENTRY_STATUSES as W6cStatuses,
  DELIVERY_MANIFEST_ORIGINS as W6cOrigins,
  DELIVERY_VISIBILITIES as W6cVisibilities,
  isDeliveryCatalogArtifact as W6cCatalogGuard,
  isDeliveryManifest as W6cManifestGuard,
  isDeliveryManifestEntry as W6cEntryGuard,
  isDeliveryPointer as W6cPointerGuard,
  isDeliverySecureGamePoolArtifact as W6cPoolGuard,
  isDeliveryTopicArtifact as W6cTopicGuard,
} from "./content-delivery-contracts.js";
import type {
  KE_CONTENT_VERSION_DELIVERY_FAILURE_CODES as W6cKeFailures,
  QUESTION_BANK_LEARNER_ARTIFACT_FAILURE_CODES as W6cQbFailures,
  isKeGetContentVersionDeliveryResponse as W6cKeResponseGuard,
  isQuestionBankGetLearnerQuestionArtifactResponse as W6cQbResponseGuard,
  rebuildQuestionBankPublishedQuestionBody as W6cRebuild,
} from "./publication-read-contracts.js";

export type _W6cKinds = Expect<Equal<(typeof W6cKinds)[number], neutral.DeliveryArtifactKind>>;
export type _W6cStatuses = Expect<Equal<(typeof W6cStatuses)[number], neutral.DeliveryEntryStatus>>;
export type _W6cOrigins = Expect<Equal<(typeof W6cOrigins)[number], neutral.DeliveryManifestOrigin>>;
export type _W6cVisibilities = Expect<Equal<(typeof W6cVisibilities)[number], neutral.DeliveryVisibility>>;
export type _W6cKeFailures = Expect<Equal<(typeof W6cKeFailures)[number], neutral.KeContentVersionDeliveryFailureCode>>;
export type _W6cQbFailures = Expect<Equal<(typeof W6cQbFailures)[number], neutral.QuestionBankLearnerQuestionArtifactFailureCode>>;
export type _W6cManifestGuardNarrows = Expect<Equal<W5lGuarded<typeof W6cManifestGuard>, neutral.DeliveryManifest>>;
export type _W6cEntryGuardNarrows = Expect<Equal<W5lGuarded<typeof W6cEntryGuard>, neutral.DeliveryManifestEntry>>;
export type _W6cPointerGuardNarrows = Expect<Equal<W5lGuarded<typeof W6cPointerGuard>, neutral.DeliveryPointer>>;
export type _W6cCatalogGuardNarrows = Expect<Equal<W5lGuarded<typeof W6cCatalogGuard>, neutral.DeliveryCatalogArtifact>>;
export type _W6cTopicGuardNarrows = Expect<Equal<W5lGuarded<typeof W6cTopicGuard>, neutral.DeliveryTopicArtifact>>;
export type _W6cPoolGuardNarrows = Expect<Equal<W5lGuarded<typeof W6cPoolGuard>, neutral.DeliverySecureGamePoolArtifact>>;
export type _W6cKeResponseGuardNarrows = Expect<Equal<W5lGuarded<typeof W6cKeResponseGuard>, neutral.KeGetContentVersionDeliveryResponse>>;
export type _W6cQbResponseGuardNarrows = Expect<Equal<W5lGuarded<typeof W6cQbResponseGuard>, neutral.QuestionBankGetLearnerQuestionArtifactResponse>>;
export type _W6cRebuildReturns = Expect<Equal<ReturnType<typeof W6cRebuild>, neutral.QuestionBankPublishedQuestionBody>>;
export type _W6cKeArtifactIsResponse = Expect<Equal<neutral.KeContentVersionDeliveryArtifact, neutral.KeGetContentVersionDeliveryResponse>>;
export type _W6cQbArtifactIsResponse = Expect<Equal<neutral.LearnerQuestionDeliveryArtifact, neutral.QuestionBankGetLearnerQuestionArtifactResponse>>;
export type _W6cEntryKeys = Expect<
  Equal<
    keyof neutral.DeliveryManifestEntry,
    "artifactKind" | "logicalKey" | "visibility" | "artifactKey" | "sourceVersionId" | "sourcePublishSequence" | "sourceContentHash" | "projectionVersion" | "status" | "heldReason"
  >
>;
export type _W6cKeResponseKeys = Expect<
  Equal<
    keyof neutral.KeGetContentVersionDeliveryResponse,
    "contentVersionId" | "artifactKind" | "artifactId" | "publishSequence" | "contentHash" | "deliveryProjectionVersion" | "deliveryBody" | "deliveryHash" | "resolvedBlocks"
  >
>;
export type _W6cQbResponseKeys = Expect<
  Equal<keyof neutral.QuestionBankGetLearnerQuestionArtifactResponse, "questionVersionId" | "questionId" | "publishSequence" | "rationaleReleasePolicy" | "contentHash" | "artifact">
>;
export type _W6cTopicKeys = Expect<Equal<keyof neutral.DeliveryTopicArtifact, "slug" | "title" | "subjectSlug" | "subjectLabel" | "itemCount" | "sections">>;
export type _W6cSectionKeys = Expect<Equal<keyof neutral.DeliveryTopicSection, "step" | "title" | "rule">>;
export type _W6cResolvedBlockKeys = Expect<Equal<keyof neutral.KeDeliveryResolvedBlock, "blockId" | "blockVersion" | "resolutionMode" | "contentVersionId" | "position">>;
export type _W6cBlockBodyKeys = Expect<Equal<keyof neutral.KeDeliveryBlockBody, "type" | "body">>;
export type _W6cPoolHasAnswer = Expect<Assignable<"correct", keyof neutral.DeliveryGamePoolItem>>;
// prettier-ignore
// @ts-expect-error — a topic section carries NO challenge / answer (allow-list {step, title, rule})
export type _NegW6cSectionChallenge = Expect<Equal<keyof neutral.DeliveryTopicSection, keyof neutral.DeliveryTopicSection | "challenge">>;
// prettier-ignore
// @ts-expect-error — the KE delivery response carries NO edge list of its own (C7 no-edge rule)
export type _NegW6cKeResponseEdges = Expect<Equal<keyof neutral.KeGetContentVersionDeliveryResponse, keyof neutral.KeGetContentVersionDeliveryResponse | "edges">>;
// prettier-ignore
// @ts-expect-error — the QB learner-artifact response carries NO answer key (C16)
export type _NegW6cQbResponseAnswerKey = Expect<Equal<keyof neutral.QuestionBankGetLearnerQuestionArtifactResponse, keyof neutral.QuestionBankGetLearnerQuestionArtifactResponse | "answerKey">>;
// prettier-ignore
// @ts-expect-error — the catalog carries NO question text
export type _NegW6cCatalogItems = Expect<Equal<keyof neutral.DeliveryCatalogArtifact, keyof neutral.DeliveryCatalogArtifact | "items">>;

// --- W11-C: FinalizeGameSession command + game.session.completed + notification.created (WAVE11_EXECUTION_BRIEF §4 "W11-C")
// The hand-written mirrors equal (or, where the hand-written shape is a stricter TS union / map, are assignable to and
// key-equal with) the generated neutral types; the runtime vocabularies equal the generated unions; the predicates
// narrow to the mirror types; the evidence answer carries the CHOICE only (no answer key, no correctness, no score).
import type {
  GAME_CORE_FINALIZE_SESSION_FAILURE_CODES as W11cFailureCodes,
  GAME_CORE_FINALIZE_SESSION_SOURCES as W11cSources,
  GAME_CORE_FINALIZE_SESSION_STATUSES as W11cStatuses,
  GameCoreFinalizeEvidence as W11cEvidence,
  GameCoreFinalizeEvidenceAnswer as W11cAnswer,
  GameCoreFinalizeResult as W11cResult,
  GameCoreFinalizeSessionFailure as W11cFailure,
  GameCoreFinalizeSessionRequest as W11cRequest,
  GameCoreFinalizeSessionResponse as W11cResponse,
  isGameCoreFinalizeSessionFailure as W11cFailureGuard,
  isGameCoreFinalizeSessionRequest as W11cRequestGuard,
  isGameCoreFinalizeSessionResponse as W11cResponseGuard,
} from "./game-finalize-session.js";
import type {
  GameSessionCompletedV1Event as W11cGameEvent,
  GameSessionCompletedV1Payload as W11cGamePayload,
  validateGameSessionCompletedV1Event as W11cGameEventGuard,
} from "./game-session-completed-events.js";
import type {
  NOTIFICATION_KINDS as W11cKinds,
  NOTIFICATION_SOURCE_CONTEXTS as W11cSourceContexts,
  NotificationCreatedV1Event as W11cNotifEvent,
  NotificationCreatedV1Payload as W11cNotifPayload,
  validateNotificationCreatedV1Event as W11cNotifEventGuard,
} from "./notification-created-events.js";
import type { GameResultDto as W11cLegacyGameResult, GameScope as W11cLegacyScope } from "./game.js";

export type _W11cSources = Expect<Equal<(typeof W11cSources)[number], neutral.GameCoreFinalizeSessionSource>>;
export type _W11cStatuses = Expect<Equal<(typeof W11cStatuses)[number], neutral.GameCoreFinalizeSessionStatus>>;
export type _W11cFailureCodes = Expect<Equal<(typeof W11cFailureCodes)[number], neutral.GameCoreFinalizeSessionFailureCode>>;
export type _W11cKinds = Expect<Equal<(typeof W11cKinds)[number], neutral.NotificationKind>>;
export type _W11cSourceContexts = Expect<Equal<(typeof W11cSourceContexts)[number], neutral.NotificationSourceContext>>;
export type _W11cAnswer = Expect<Equal<W11cAnswer, neutral.GameCoreFinalizeEvidenceAnswer>>;
export type _W11cEvidence = Expect<Equal<W11cEvidence, neutral.GameCoreFinalizeEvidence>>;
export type _W11cRequest = Expect<Equal<W11cRequest, neutral.GameCoreFinalizeSessionRequest>>;
export type _W11cFailure = Expect<Equal<W11cFailure, neutral.GameCoreFinalizeSessionFailure>>;
export type _W11cGamePayload = Expect<Equal<W11cGamePayload, neutral.GameSessionCompletedPayload>>;
// the result IS the hand-written GameResultDto; its GameScope union is a stricter form of the neutral closed scope object
export type _W11cResultIsLegacy = Expect<Equal<W11cResult, W11cLegacyGameResult>>;
export type _W11cResultAssignable = Expect<Assignable<W11cResult, neutral.GameCoreFinalizeResult>>;
export type _W11cResultKeys = Expect<Equal<keyof W11cResult, keyof neutral.GameCoreFinalizeResult>>;
export type _W11cScopeAssignable = Expect<Assignable<W11cLegacyScope, neutral.GameCoreFinalizeScope>>;
export type _W11cResponseAssignable = Expect<Assignable<W11cResponse, neutral.GameCoreFinalizeSessionResponse>>;
export type _W11cResponseKeys = Expect<Equal<keyof W11cResponse, keyof neutral.GameCoreFinalizeSessionResponse>>;
// the params map: Record<string, string> is the stricter TS form of the generated index signature
export type _W11cNotifPayloadAssignable = Expect<Assignable<W11cNotifPayload, neutral.NotificationCreatedPayload>>;
export type _W11cNotifPayloadKeys = Expect<Equal<keyof W11cNotifPayload, keyof neutral.NotificationCreatedPayload>>;
export type _W11cGameEventAssignable = Expect<Assignable<W11cGameEvent, neutral.EventEnvelope>>;
export type _W11cNotifEventAssignable = Expect<Assignable<W11cNotifEvent, neutral.EventEnvelope>>;
export type _W11cRequestGuardNarrows = Expect<Equal<W5lGuarded<typeof W11cRequestGuard>, W11cRequest>>;
export type _W11cResponseGuardNarrows = Expect<Equal<W5lGuarded<typeof W11cResponseGuard>, W11cResponse>>;
export type _W11cFailureGuardNarrows = Expect<Equal<W5lGuarded<typeof W11cFailureGuard>, W11cFailure>>;
export type _W11cGameEventGuardNarrows = Expect<Equal<W5lGuarded<typeof W11cGameEventGuard>, W11cGameEvent>>;
export type _W11cNotifEventGuardNarrows = Expect<Equal<W5lGuarded<typeof W11cNotifEventGuard>, W11cNotifEvent>>;
export type _W11cAnswerKeys = Expect<Equal<keyof neutral.GameCoreFinalizeEvidenceAnswer, "itemId" | "selectedIndex" | "elapsedMs">>;
export type _W11cGamePayloadKeys = Expect<
  Equal<
    keyof neutral.GameSessionCompletedPayload,
    "sessionId" | "userId" | "mode" | "finalizationVersion" | "totalScore" | "correctCount" | "wrongCount" | "isPerfect" | "durationMs" | "completedAt"
  >
>;
export type _W11cNotifPayloadKeyList = Expect<
  Equal<keyof neutral.NotificationCreatedPayload, "sourceContext" | "sourceKey" | "recipientUserId" | "kind" | "params" | "occurredAt">
>;
// prettier-ignore
// @ts-expect-error — an evidence answer carries NO answer key (correctness is recomputed by the owner)
export type _NegW11cAnswerKey = Expect<Equal<keyof neutral.GameCoreFinalizeEvidenceAnswer, keyof neutral.GameCoreFinalizeEvidenceAnswer | "correctIndex">>;
// prettier-ignore
// @ts-expect-error — an evidence answer carries NO client-claimed correctness or score
export type _NegW11cAnswerScore = Expect<Equal<keyof neutral.GameCoreFinalizeEvidenceAnswer, keyof neutral.GameCoreFinalizeEvidenceAnswer | "isCorrect" | "points">>;
// prettier-ignore
// @ts-expect-error — `mention` is not a v1 notification kind (no producer, D-W11-14)
export type _NegW11cMention = Expect<Assignable<"mention", neutral.NotificationKind>>;

// --- W7-C (WAVE7_EXECUTION_BRIEF §4 "W7-C"): the Learning facts, the digests and the combined baseline page -----------
// The hand-written row states, digests and baseline rows EQUAL the generated neutral types (the generated `*FactState` /
// `TextDigestOrNull` include `null`, the tombstone / SQL NULL form); the payloads are stricter discriminated unions
// (`state` / `review` is null iff deleted / removed), assignable to and key-equal with the generated payloads; the
// closed vocabularies equal the generated unions and every predicate narrows to its mirror type.
import type {
  LearningLegacyTagsElement as W7cTagsElement,
  TagsDigest as W7cTagsDigest,
  TextDigest as W7cTextDigest,
} from "./learning-text-digest.js";
import type {
  TOPIC_PROGRESS_CHANGED_CAUSES as W7cCauses,
  TopicProgressChangedEvent as W7cTopicEvent,
  TopicProgressChangedPayload as W7cTopicPayload,
  TopicProgressFactState as W7cTopicState,
  isTopicProgressChangedPayload as W7cTopicPayloadGuard,
  isTopicProgressFactState as W7cTopicStateGuard,
  validateTopicProgressChangedEvent as W7cTopicEventGuard,
} from "./topic-progress-changed-events.js";
import type {
  WrongAnswerChangedEvent as W7cWrongEvent,
  WrongAnswerChangedPayload as W7cWrongPayload,
  WrongAnswerFactState as W7cWrongState,
  isWrongAnswerChangedPayload as W7cWrongPayloadGuard,
  validateWrongAnswerChangedEvent as W7cWrongEventGuard,
} from "./wrong-answer-changed-events.js";
import type {
  SR_REVIEW_RECORDED_CHANGES as W7cChanges,
  SrReviewFactReview as W7cReview,
  SrReviewRecordedEvent as W7cReviewEvent,
  SrReviewRecordedPayload as W7cReviewPayload,
  isSrReviewRecordedPayload as W7cReviewPayloadGuard,
  validateSrReviewRecordedEvent as W7cReviewEventGuard,
} from "./sr-review-recorded-events.js";
import type {
  StudySessionFactState as W7cSessionState,
  StudySessionStateChangedEvent as W7cSessionEvent,
  StudySessionStateChangedPayload as W7cSessionPayload,
  isStudySessionStateChangedPayload as W7cSessionPayloadGuard,
  validateStudySessionStateChangedEvent as W7cSessionEventGuard,
} from "./study-session-state-changed-events.js";
import type {
  SrItemFactState as W7cItemState,
  SrItemStateChangedEvent as W7cItemEvent,
  SrItemStateChangedPayload as W7cItemPayload,
  isSrItemStateChangedPayload as W7cItemPayloadGuard,
  validateSrItemStateChangedEvent as W7cItemEventGuard,
} from "./sr-item-state-changed-events.js";
import type {
  GetLearningBaselineRequest as W7cBaselineRequest,
  GetLearningBaselineResponse as W7cBaselineResponse,
  LearningBaselineLearner as W7cBaselineLearner,
  LearningBaselineTopicProgress as W7cBaselineTopicProgress,
  LearningBaselineWrongAnswer as W7cBaselineWrongAnswer,
  isGetLearningBaselineRequest as W7cBaselineRequestGuard,
  isGetLearningBaselineResponse as W7cBaselineResponseGuard,
} from "./learning-baseline-snapshot.js";

export type _W7cTextDigest = Expect<Equal<W7cTextDigest, neutral.TextDigest>>;
export type _W7cTextDigestOrNull = Expect<Equal<W7cTextDigest | null, neutral.TextDigestOrNull>>;
export type _W7cTagsDigest = Expect<Equal<W7cTagsDigest, neutral.TagsDigest>>;
export type _W7cTagsElement = Expect<Equal<W7cTagsElement, neutral.LegacyTagsElement>>;
export type _W7cCauses = Expect<Equal<(typeof W7cCauses)[number], neutral.TopicProgressChangedCause>>;
export type _W7cChanges = Expect<Equal<(typeof W7cChanges)[number], neutral.SrReviewRecordedChange>>;
export type _W7cTopicState = Expect<Equal<W7cTopicState | null, neutral.TopicProgressFactState>>;
export type _W7cWrongState = Expect<Equal<W7cWrongState | null, neutral.WrongAnswerFactState>>;
export type _W7cReview = Expect<Equal<W7cReview | null, neutral.SrReviewFactReview>>;
export type _W7cSessionState = Expect<Equal<W7cSessionState | null, neutral.StudySessionFactState>>;
export type _W7cItemState = Expect<Equal<W7cItemState | null, neutral.SrItemFactState>>;
export type _W7cTopicPayload = Expect<Assignable<W7cTopicPayload, neutral.TopicProgressChangedPayload>>;
export type _W7cTopicPayloadKeys = Expect<Equal<keyof W7cTopicPayload, keyof neutral.TopicProgressChangedPayload>>;
export type _W7cWrongPayload = Expect<Assignable<W7cWrongPayload, neutral.WrongAnswerChangedPayload>>;
export type _W7cWrongPayloadKeys = Expect<Equal<keyof W7cWrongPayload, keyof neutral.WrongAnswerChangedPayload>>;
export type _W7cReviewPayload = Expect<Assignable<W7cReviewPayload, neutral.SrReviewRecordedPayload>>;
export type _W7cReviewPayloadKeys = Expect<Equal<keyof W7cReviewPayload, keyof neutral.SrReviewRecordedPayload>>;
export type _W7cSessionPayload = Expect<Assignable<W7cSessionPayload, neutral.StudySessionStateChangedPayload>>;
export type _W7cSessionPayloadKeys = Expect<Equal<keyof W7cSessionPayload, keyof neutral.StudySessionStateChangedPayload>>;
export type _W7cItemPayload = Expect<Assignable<W7cItemPayload, neutral.SrItemStateChangedPayload>>;
export type _W7cItemPayloadKeys = Expect<Equal<keyof W7cItemPayload, keyof neutral.SrItemStateChangedPayload>>;
export type _W7cTopicEvent = Expect<Assignable<W7cTopicEvent, neutral.EventEnvelope>>;
export type _W7cWrongEvent = Expect<Assignable<W7cWrongEvent, neutral.EventEnvelope>>;
export type _W7cReviewEvent = Expect<Assignable<W7cReviewEvent, neutral.EventEnvelope>>;
export type _W7cSessionEvent = Expect<Assignable<W7cSessionEvent, neutral.EventEnvelope>>;
export type _W7cItemEvent = Expect<Assignable<W7cItemEvent, neutral.EventEnvelope>>;
export type _W7cBaselineRequest = Expect<Equal<W7cBaselineRequest, neutral.GetLearningBaselineRequest>>;
export type _W7cBaselineResponse = Expect<Equal<W7cBaselineResponse, neutral.GetLearningBaselineResponse>>;
export type _W7cBaselineLearner = Expect<Equal<W7cBaselineLearner, neutral.LearningBaselineLearner>>;
export type _W7cBaselineWrongAnswer = Expect<Equal<W7cBaselineWrongAnswer, neutral.LearningBaselineWrongAnswer>>;
export type _W7cBaselineTopicProgress = Expect<Equal<W7cBaselineTopicProgress, neutral.LearningBaselineTopicProgress>>;
export type _W7cTopicStateGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cTopicStateGuard>, W7cTopicState>>;
export type _W7cTopicPayloadGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cTopicPayloadGuard>, W7cTopicPayload>>;
export type _W7cWrongPayloadGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cWrongPayloadGuard>, W7cWrongPayload>>;
export type _W7cReviewPayloadGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cReviewPayloadGuard>, W7cReviewPayload>>;
export type _W7cSessionPayloadGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cSessionPayloadGuard>, W7cSessionPayload>>;
export type _W7cItemPayloadGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cItemPayloadGuard>, W7cItemPayload>>;
export type _W7cTopicEventGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cTopicEventGuard>, W7cTopicEvent>>;
export type _W7cWrongEventGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cWrongEventGuard>, W7cWrongEvent>>;
export type _W7cReviewEventGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cReviewEventGuard>, W7cReviewEvent>>;
export type _W7cSessionEventGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cSessionEventGuard>, W7cSessionEvent>>;
export type _W7cItemEventGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cItemEventGuard>, W7cItemEvent>>;
export type _W7cBaselineRequestGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cBaselineRequestGuard>, W7cBaselineRequest>>;
export type _W7cBaselineResponseGuardNarrows = Expect<Equal<W5lGuarded<typeof W7cBaselineResponseGuard>, W7cBaselineResponse>>;
export type _W7cPayloadKeyList = Expect<Equal<keyof neutral.TopicProgressChangedPayload, "userId" | "topicKey" | "deleted" | "cause" | "state">>;
// prettier-ignore
// @ts-expect-error — a fact carries NO raw correct-reasoning text: the field is a digest, never a string
export type _NegW7cRawReasoning = Expect<Assignable<string, NonNullable<neutral.WrongAnswerFactState>["correctReasoning"]>>;
// prettier-ignore
// @ts-expect-error — no fact payload carries a Preparation key (T8)
export type _NegW7cPreparationKey = Expect<Equal<keyof neutral.TopicProgressChangedPayload, keyof neutral.TopicProgressChangedPayload | "preparationId">>;

// --- W8-C (WAVE8_EXECUTION_BRIEF §4 "W8-C"): the Planner facts, the row digest and the combined Planner baseline page --------
// The hand-written payloads, recorded inputs and baseline rows EQUAL the generated neutral types (the generated
// `PlannerTaskCarryInput` / `PlannerTaskReconcileInput` include `null`, the "not recorded" form); the closed `cause`
// vocabulary equals the generated union, the stream literal equals the generated const and every predicate narrows to
// its mirror type.
import type {
  LEARNER_PLANNER_FACTS_AGGREGATE_TYPE as W8cAggregateType,
  PLANNER_FACT_CAUSES as W8cCauses,
  PlannerProgramDayStateChangedEvent as W8cDayEvent,
  PlannerProgramDayStateChangedPayload as W8cDayPayload,
  isPlannerProgramDayStateChangedPayload as W8cDayPayloadGuard,
  validatePlannerProgramDayStateChangedEvent as W8cDayEventGuard,
} from "./planner-program-day-state-changed-events.js";
import type {
  PlannerTaskCarryInput as W8cCarryInput,
  PlannerTaskReconcileInput as W8cReconcileInput,
  PlannerTaskStateChangedEvent as W8cTaskEvent,
  PlannerTaskStateChangedPayload as W8cTaskPayload,
  isPlannerTaskCarryInput as W8cCarryInputGuard,
  isPlannerTaskStateChangedPayload as W8cTaskPayloadGuard,
  validatePlannerTaskStateChangedEvent as W8cTaskEventGuard,
} from "./planner-task-state-changed-events.js";
import type { PlannerProgramDayRowState as W8cDayRowState, PlannerTaskRowState as W8cTaskRowState } from "./planner-row-digest.js";
import type {
  GetPlannerBaselineRequest as W8cBaselineRequest,
  GetPlannerBaselineResponse as W8cBaselineResponse,
  PlannerBaselineLearner as W8cBaselineLearner,
  PlannerBaselineProgramDay as W8cBaselineDay,
  PlannerBaselineTask as W8cBaselineTask,
  isGetPlannerBaselineRequest as W8cBaselineRequestGuard,
  isGetPlannerBaselineResponse as W8cBaselineResponseGuard,
} from "./planner-baseline-snapshot.js";

export type _W8cCauses = Expect<Equal<(typeof W8cCauses)[number], neutral.PlannerFactCause>>;
export type _W8cAggregateType = Expect<Equal<typeof W8cAggregateType, neutral.LearnerPlannerFactsAggregateType>>;
export type _W8cDayPayload = Expect<Equal<W8cDayPayload, neutral.PlannerProgramDayStateChangedPayload>>;
export type _W8cTaskPayload = Expect<Equal<W8cTaskPayload, neutral.PlannerTaskStateChangedPayload>>;
export type _W8cCarryInput = Expect<Equal<W8cCarryInput | null, neutral.PlannerTaskCarryInput>>;
export type _W8cReconcileInput = Expect<Equal<W8cReconcileInput | null, neutral.PlannerTaskReconcileInput>>;
export type _W8cDayRowStateKeys = Expect<Equal<keyof W8cDayRowState, Exclude<keyof neutral.PlannerProgramDayStateChangedPayload, "cause" | "rowSha256">>>;
export type _W8cTaskRowStateKeys = Expect<
  Equal<keyof W8cTaskRowState, Exclude<keyof neutral.PlannerTaskStateChangedPayload, "cause" | "rowSha256" | "carryInput" | "reconcileInput">>
>;
export type _W8cDayEvent = Expect<Assignable<W8cDayEvent, neutral.EventEnvelope>>;
export type _W8cTaskEvent = Expect<Assignable<W8cTaskEvent, neutral.EventEnvelope>>;
export type _W8cBaselineRequest = Expect<Equal<W8cBaselineRequest, neutral.GetPlannerBaselineRequest>>;
export type _W8cBaselineResponse = Expect<Equal<W8cBaselineResponse, neutral.GetPlannerBaselineResponse>>;
export type _W8cBaselineLearner = Expect<Equal<W8cBaselineLearner, neutral.PlannerBaselineLearner>>;
export type _W8cBaselineDay = Expect<Equal<W8cBaselineDay, neutral.PlannerBaselineProgramDay>>;
export type _W8cBaselineTask = Expect<Equal<W8cBaselineTask, neutral.PlannerBaselineTask>>;
export type _W8cDayPayloadGuardNarrows = Expect<Equal<W5lGuarded<typeof W8cDayPayloadGuard>, W8cDayPayload>>;
export type _W8cTaskPayloadGuardNarrows = Expect<Equal<W5lGuarded<typeof W8cTaskPayloadGuard>, W8cTaskPayload>>;
export type _W8cCarryInputGuardNarrows = Expect<Equal<W5lGuarded<typeof W8cCarryInputGuard>, W8cCarryInput>>;
export type _W8cDayEventGuardNarrows = Expect<Equal<W5lGuarded<typeof W8cDayEventGuard>, W8cDayEvent>>;
export type _W8cTaskEventGuardNarrows = Expect<Equal<W5lGuarded<typeof W8cTaskEventGuard>, W8cTaskEvent>>;
export type _W8cBaselineRequestGuardNarrows = Expect<Equal<W5lGuarded<typeof W8cBaselineRequestGuard>, W8cBaselineRequest>>;
export type _W8cBaselineResponseGuardNarrows = Expect<Equal<W5lGuarded<typeof W8cBaselineResponseGuard>, W8cBaselineResponse>>;
// prettier-ignore
// @ts-expect-error — a Planner fact carries NO raw title text: the field is a digest, never a string
export type _NegW8cRawTitle = Expect<Assignable<string, neutral.PlannerTaskStateChangedPayload["title"]>>;
// prettier-ignore
// @ts-expect-error — no Planner fact payload carries a Preparation key (T8)
export type _NegW8cPreparationKey = Expect<Equal<keyof neutral.PlannerTaskStateChangedPayload, keyof neutral.PlannerTaskStateChangedPayload | "preparationId">>;
// prettier-ignore
// @ts-expect-error — `edited` is not a v1 Planner fact cause (closed vocabulary; a new cause is a new version)
export type _NegW8cEditedCause = Expect<Assignable<"edited", neutral.PlannerFactCause>>;

// --- W10-C (WAVE10_EXECUTION_BRIEF §4 "W10-C"): the AI Learner-Context read model and the tool invocation document ---------
// The hand-written request / response / nested objects EQUAL the generated neutral types; the enum vocabularies equal the
// generated unions (and the task status / exam type sets equal the Wave 4 planner / assessment ones); every predicate
// narrows to its mirror type.
import type {
  AI_LEARNER_CONTEXT_FRESHNESS_VALUES as W10cFreshnessValues,
  AI_LEARNER_CONTEXT_SOURCE_NAMES as W10cSourceNames,
  AI_LEARNER_CONTEXT_STATUSES as W10cStatuses,
  AiLearnerContextExam as W10cExam,
  AiLearnerContextSourceFreshness as W10cSourceFreshness,
  AiLearnerContextStudySummary as W10cStudySummary,
  AiLearnerContextTask as W10cTask,
  AiLearnerContextTodayActivity as W10cTodayActivity,
  AiLearnerContextTodayProgram as W10cTodayProgram,
  GetAiLearnerContextRequest as W10cRequest,
  GetAiLearnerContextResponse as W10cResponse,
  isGetAiLearnerContextRequest as W10cRequestGuard,
  isGetAiLearnerContextResponse as W10cResponseGuard,
} from "./ai-learner-context.js";
import type {
  AI_TOOL_CONFIRMATION_MODES as W10cModes,
  AiToolInvocation as W10cInvocation,
  AiToolInvocationConfirmation as W10cConfirmation,
  AiToolInvocationScope as W10cScope,
  isAiToolInvocation as W10cInvocationGuard,
} from "./ai-tool-invocation.js";

export type _W10cStatuses = Expect<Equal<(typeof W10cStatuses)[number], neutral.GetAiLearnerContextResponse["status"]>>;
export type _W10cSourceNames = Expect<Equal<(typeof W10cSourceNames)[number], neutral.AiLearnerContextSourceName>>;
export type _W10cFreshnessValues = Expect<Equal<(typeof W10cFreshnessValues)[number], neutral.AiLearnerContextFreshness>>;
export type _W10cTaskStatus = Expect<Equal<neutral.AiLearnerContextTask["status"], neutral.PlannerTaskStatus>>;
export type _W10cExamType = Expect<Equal<neutral.AiLearnerContextExam["examType"], neutral.AssessmentExamType>>;
export type _W10cRequest = Expect<Equal<W10cRequest, neutral.GetAiLearnerContextRequest>>;
export type _W10cResponse = Expect<Equal<W10cResponse, neutral.GetAiLearnerContextResponse>>;
export type _W10cSourceFreshness = Expect<Equal<W10cSourceFreshness, neutral.AiLearnerContextSourceFreshness>>;
export type _W10cTodayActivity = Expect<Equal<W10cTodayActivity, neutral.AiLearnerContextTodayActivity>>;
export type _W10cStudySummary = Expect<Equal<W10cStudySummary, neutral.AiLearnerContextStudySummary>>;
export type _W10cTodayProgram = Expect<Equal<W10cTodayProgram, neutral.AiLearnerContextTodayProgram>>;
export type _W10cTask = Expect<Equal<W10cTask, neutral.AiLearnerContextTask>>;
export type _W10cExam = Expect<Equal<W10cExam, neutral.AiLearnerContextExam>>;
export type _W10cModes = Expect<Equal<(typeof W10cModes)[number], neutral.AiToolConfirmationMode>>;
export type _W10cInvocation = Expect<Equal<W10cInvocation, neutral.AiToolInvocation>>;
export type _W10cScope = Expect<Equal<W10cScope, neutral.AiToolInvocationScope>>;
export type _W10cConfirmation = Expect<Equal<W10cConfirmation, neutral.AiToolInvocationConfirmation>>;
export type _W10cRequestGuardNarrows = Expect<Equal<W5lGuarded<typeof W10cRequestGuard>, W10cRequest>>;
export type _W10cResponseGuardNarrows = Expect<Equal<W5lGuarded<typeof W10cResponseGuard>, W10cResponse>>;
export type _W10cInvocationGuardNarrows = Expect<Equal<W5lGuarded<typeof W10cInvocationGuard>, W10cInvocation>>;
// prettier-ignore
// @ts-expect-error — `periodDays` is the legacy label 14 only (D-W10-19); any other window is not a v1 value
export type _NegW10cPeriodDays = Expect<Assignable<7, neutral.AiLearnerContextStudySummary["periodDays"]>>;
// prettier-ignore
// @ts-expect-error — the AI learner-context request names the learner only: no Preparation key (§R5.2)
export type _NegW10cRequestPreparationKey = Expect<Equal<keyof neutral.GetAiLearnerContextRequest, keyof neutral.GetAiLearnerContextRequest | "preparationId">>;
// prettier-ignore
// @ts-expect-error — a tool invocation's scope is closed: no model-supplied key beyond userId / preparationId (§AI19)
export type _NegW10cScopeExtraKey = Expect<Equal<keyof neutral.AiToolInvocationScope, keyof neutral.AiToolInvocationScope | "examId">>;

// --- W9-C (WAVE9_EXECUTION_BRIEF §4 "W9-C"): the Exam Catalog scoring policy, the Assessment learner views and request
// bodies, the attempt-completed fact and the historical results baseline query ---------------------------------------
// The hand-written objects EQUAL the generated neutral types; the enum vocabularies equal the generated unions; every
// predicate narrows to its mirror type.
import type {
  EXAM_SCORING_RULE_KINDS as W9cRuleKinds,
  ExamScoringPolicyV1 as W9cPolicy,
  isExamScoringPolicy as W9cPolicyGuard,
} from "./exam-scoring-policy.js";
import type {
  ASSESSMENT_ATTEMPT_STATUSES as W9cStatuses,
  ASSESSMENT_RESULT_ORIGINS as W9cOrigins,
  ASSESSMENT_SECTION_MAPPING_STATUSES as W9cMappingStatuses,
  AssessmentHistoricalResultSection as W9cHistoricalSection,
  AssessmentHistoricalResultView as W9cHistoricalView,
  AssessmentLearnerAttemptQuestion as W9cAttemptQuestion,
  AssessmentLearnerAttemptResponse as W9cAttemptResponse,
  AssessmentLearnerAttemptView as W9cAttemptView,
  AssessmentLearnerResultSection as W9cResultSection,
  AssessmentLearnerResultView as W9cResultView,
  AssessmentRecordAnswerRequest as W9cRecordAnswer,
  AssessmentStartAttemptRequest as W9cStartAttempt,
  isHistoricalResultView as W9cHistoricalViewGuard,
  isLearnerAttemptView as W9cAttemptViewGuard,
  isLearnerResultView as W9cResultViewGuard,
  isRecordAnswerRequest as W9cRecordAnswerGuard,
  isStartAttemptRequest as W9cStartAttemptGuard,
} from "./assessment-attempt.js";
import type {
  ASSESSMENT_ATTEMPT_OUTCOMES as W9cOutcomes,
  AssessmentAttemptCompletedQuestionV1 as W9cCompletedQuestion,
  AssessmentAttemptCompletedSectionV1 as W9cCompletedSection,
  AssessmentAttemptCompletedV1Payload as W9cCompletedPayload,
  isAssessmentAttemptCompletedV1Payload as W9cCompletedPayloadGuard,
} from "./assessment-attempt-completed-events.js";
import type {
  GetHistoricalResultsBaselineRequestV1 as W9cBaselineRequest,
  GetHistoricalResultsBaselineResponseV1 as W9cBaselineResponse,
  HistoricalBaselineExamV1 as W9cBaselineExam,
  HistoricalBaselineSubjectResultV1 as W9cBaselineSubject,
  HistoricalBaselineTopicResultV1 as W9cBaselineTopic,
  HistoricalBaselineUserV1 as W9cBaselineUser,
  isGetHistoricalResultsBaselineRequest as W9cBaselineRequestGuard,
  isGetHistoricalResultsBaselineResponse as W9cBaselineResponseGuard,
} from "./assessment-historical-baseline.js";

export type _W9cRuleKinds = Expect<Equal<(typeof W9cRuleKinds)[number], neutral.ExamScoringRuleKind>>;
export type _W9cPolicy = Expect<Equal<W9cPolicy, neutral.ExamScoringPolicy>>;
export type _W9cStatuses = Expect<Equal<(typeof W9cStatuses)[number], neutral.AssessmentAttemptStatus>>;
export type _W9cOrigins = Expect<Equal<(typeof W9cOrigins)[number], neutral.AssessmentResultOrigin>>;
export type _W9cMappingStatuses = Expect<Equal<(typeof W9cMappingStatuses)[number], neutral.AssessmentSectionMappingStatus>>;
export type _W9cAttemptQuestion = Expect<Equal<W9cAttemptQuestion, neutral.LearnerAttemptQuestion>>;
export type _W9cAttemptResponse = Expect<Equal<W9cAttemptResponse, neutral.LearnerAttemptResponse>>;
export type _W9cAttemptView = Expect<Equal<W9cAttemptView, neutral.LearnerAttemptView>>;
export type _W9cResultSection = Expect<Equal<W9cResultSection, neutral.LearnerResultSection>>;
export type _W9cResultView = Expect<Equal<W9cResultView, neutral.LearnerResultView>>;
export type _W9cHistoricalSection = Expect<Equal<W9cHistoricalSection, neutral.HistoricalResultSection>>;
export type _W9cHistoricalView = Expect<Equal<W9cHistoricalView, neutral.HistoricalResultView>>;
export type _W9cStartAttempt = Expect<Equal<W9cStartAttempt, neutral.StartAttemptRequest>>;
export type _W9cRecordAnswer = Expect<Equal<W9cRecordAnswer, neutral.RecordAnswerRequest>>;
export type _W9cOutcomes = Expect<Equal<(typeof W9cOutcomes)[number], neutral.AssessmentAttemptOutcome>>;
export type _W9cCompletedSection = Expect<Equal<W9cCompletedSection, neutral.AssessmentAttemptCompletedSection>>;
export type _W9cCompletedQuestion = Expect<Equal<W9cCompletedQuestion, neutral.AssessmentAttemptCompletedQuestion>>;
export type _W9cCompletedPayload = Expect<Equal<W9cCompletedPayload, neutral.AssessmentAttemptCompletedPayload>>;
export type _W9cBaselineRequest = Expect<Equal<W9cBaselineRequest, neutral.GetHistoricalResultsBaselineRequest>>;
export type _W9cBaselineResponse = Expect<Equal<W9cBaselineResponse, neutral.GetHistoricalResultsBaselineResponse>>;
export type _W9cBaselineUser = Expect<Equal<W9cBaselineUser, neutral.HistoricalBaselineUser>>;
export type _W9cBaselineExam = Expect<Equal<W9cBaselineExam, neutral.HistoricalBaselineExam>>;
export type _W9cBaselineSubject = Expect<Equal<W9cBaselineSubject, neutral.HistoricalBaselineSubjectResult>>;
export type _W9cBaselineTopic = Expect<Equal<W9cBaselineTopic, neutral.HistoricalBaselineTopicResult>>;
export type _W9cPolicyGuardNarrows = Expect<Equal<W5lGuarded<typeof W9cPolicyGuard>, W9cPolicy>>;
export type _W9cAttemptViewGuardNarrows = Expect<Equal<W5lGuarded<typeof W9cAttemptViewGuard>, W9cAttemptView>>;
export type _W9cResultViewGuardNarrows = Expect<Equal<W5lGuarded<typeof W9cResultViewGuard>, W9cResultView>>;
export type _W9cHistoricalViewGuardNarrows = Expect<Equal<W5lGuarded<typeof W9cHistoricalViewGuard>, W9cHistoricalView>>;
export type _W9cStartAttemptGuardNarrows = Expect<Equal<W5lGuarded<typeof W9cStartAttemptGuard>, W9cStartAttempt>>;
export type _W9cRecordAnswerGuardNarrows = Expect<Equal<W5lGuarded<typeof W9cRecordAnswerGuard>, W9cRecordAnswer>>;
export type _W9cCompletedPayloadGuardNarrows = Expect<Equal<W5lGuarded<typeof W9cCompletedPayloadGuard>, W9cCompletedPayload>>;
export type _W9cBaselineRequestGuardNarrows = Expect<Equal<W5lGuarded<typeof W9cBaselineRequestGuard>, W9cBaselineRequest>>;
export type _W9cBaselineResponseGuardNarrows = Expect<Equal<W5lGuarded<typeof W9cBaselineResponseGuard>, W9cBaselineResponse>>;
// prettier-ignore
// @ts-expect-error — the learner key ban is verbatim (T10): the attempt view names the selections `responses`, never `answers`
export type _NegW9cAnswersKey = Expect<Equal<keyof neutral.LearnerAttemptView, keyof neutral.LearnerAttemptView | "answers">>;
// prettier-ignore
// @ts-expect-error — the start request is server-scoped (T9, D-W9-7): no user or Preparation selector
export type _NegW9cStartPreparation = Expect<Equal<keyof neutral.StartAttemptRequest, keyof neutral.StartAttemptRequest | "preparationId">>;
// prettier-ignore
// @ts-expect-error — the completed fact is bounded (T6): a question carries no selected option
export type _NegW9cSelectedOption = Expect<Equal<keyof neutral.AssessmentAttemptCompletedQuestion, keyof neutral.AssessmentAttemptCompletedQuestion | "selectedOptionId">>;
// prettier-ignore
// @ts-expect-error — `PARTIAL` is not a v1 outcome (closed vocabulary; deterministic MCQ grading only)
export type _NegW9cPartialOutcome = Expect<Assignable<"PARTIAL", neutral.AssessmentAttemptOutcome>>;

// --- W12-C (WAVE12_EXECUTION_BRIEF §4 "W12-C"): Realtime Game protocol and Game Core reserve command -----------------
import type {
  REALTIME_GAME_ANSWER_SHAPES as W12cAnswerShapes,
  REALTIME_GAME_ANSWER_VERDICTS as W12cAnswerVerdicts,
  REALTIME_GAME_CHECKPOINT_STATUSES as W12cCheckpointStatuses,
  REALTIME_GAME_FINALIZE_STATES as W12cFinalizeStates,
  REALTIME_GAME_TERMINATION_OUTCOMES as W12cTerminationOutcomes,
  RealtimeGameAnswerMessage as W12cAnswerMessage,
  RealtimeGameAnswerResultMessage as W12cAnswerResultMessage,
  RealtimeGameCheckpoint as W12cCheckpoint,
  RealtimeGameErrorMessage as W12cErrorMessage,
  RealtimeGameFinalizeStatusMessage as W12cFinalizeStatusMessage,
  RealtimeGameHelloMessage as W12cHelloMessage,
  RealtimeGameHelloStart as W12cHelloStart,
  RealtimeGameLeaveMessage as W12cLeaveMessage,
  RealtimeGamePingMessage as W12cPingMessage,
  RealtimeGamePongMessage as W12cPongMessage,
  RealtimeGameQuestionItem as W12cQuestionItem,
  RealtimeGameQuestionMessage as W12cQuestionMessage,
  RealtimeGameResumeMessage as W12cResumeMessage,
  RealtimeGameServerItem as W12cServerItem,
  RealtimeGameTerminatedMessage as W12cTerminatedMessage,
  RealtimeGameWelcomeMessage as W12cWelcomeMessage,
  isRealtimeGameAnswerMessage as W12cAnswerGuard,
  isRealtimeGameAnswerResultMessage as W12cAnswerResultGuard,
  isRealtimeGameCheckpoint as W12cCheckpointGuard,
  isRealtimeGameErrorMessage as W12cErrorGuard,
  isRealtimeGameFinalizeStatusMessage as W12cFinalizeStatusGuard,
  isRealtimeGameHelloMessage as W12cHelloGuard,
  isRealtimeGameLeaveMessage as W12cLeaveGuard,
  isRealtimeGamePingMessage as W12cPingGuard,
  isRealtimeGamePongMessage as W12cPongGuard,
  isRealtimeGameQuestionMessage as W12cQuestionGuard,
  isRealtimeGameResumeMessage as W12cResumeGuard,
  isRealtimeGameTerminatedMessage as W12cTerminatedGuard,
  isRealtimeGameWelcomeMessage as W12cWelcomeGuard,
} from "./realtime-game-protocol.js";
import type {
  GAME_CORE_RESERVE_REALTIME_SESSION_FAILURE_CODES as W12cReserveFailureCodes,
  GameCoreReserveRealtimeSessionAnswerKey as W12cReserveAnswerKey,
  GameCoreReserveRealtimeSessionFailure as W12cReserveFailure,
  GameCoreReserveRealtimeSessionItem as W12cReserveItem,
  GameCoreReserveRealtimeSessionRequest as W12cReserveRequest,
  GameCoreReserveRealtimeSessionResponse as W12cReserveResponse,
  isGameCoreReserveRealtimeSessionFailure as W12cReserveFailureGuard,
  isGameCoreReserveRealtimeSessionRequest as W12cReserveRequestGuard,
  isGameCoreReserveRealtimeSessionResponse as W12cReserveResponseGuard,
} from "./game-reserve-realtime-session.js";

export type _W12cAnswerShapes = Expect<Equal<(typeof W12cAnswerShapes)[number], neutral.RealtimeGameAnswerShape>>;
export type _W12cAnswerVerdicts = Expect<Equal<(typeof W12cAnswerVerdicts)[number], neutral.RealtimeGameAnswerVerdict>>;
export type _W12cFinalizeStates = Expect<Equal<(typeof W12cFinalizeStates)[number], neutral.RealtimeGameFinalizeState>>;
export type _W12cTerminationOutcomes = Expect<Equal<(typeof W12cTerminationOutcomes)[number], neutral.RealtimeGameTerminationOutcome>>;
export type _W12cCheckpointStatuses = Expect<Equal<(typeof W12cCheckpointStatuses)[number], neutral.RealtimeGameCheckpointStatus>>;
export type _W12cReserveFailureCodes = Expect<Equal<(typeof W12cReserveFailureCodes)[number], neutral.GameCoreReserveRealtimeSessionFailureCode>>;

export type _W12cHelloStartAssignable = Expect<Assignable<W12cHelloStart, neutral.RealtimeGameHelloStart>>;
export type _W12cHelloStartKeys = Expect<Equal<keyof W12cHelloStart, keyof neutral.RealtimeGameHelloStart>>;
export type _W12cHelloAssignable = Expect<Assignable<W12cHelloMessage, neutral.RealtimeGameHelloMessage>>;
export type _W12cHelloKeys = Expect<Equal<keyof W12cHelloMessage, keyof neutral.RealtimeGameHelloMessage>>;
export type _W12cResume = Expect<Equal<W12cResumeMessage, neutral.RealtimeGameResumeMessage>>;
export type _W12cAnswer = Expect<Equal<W12cAnswerMessage, neutral.RealtimeGameAnswerMessage>>;
export type _W12cLeave = Expect<Equal<W12cLeaveMessage, neutral.RealtimeGameLeaveMessage>>;
export type _W12cPing = Expect<Equal<W12cPingMessage, neutral.RealtimeGamePingMessage>>;
export type _W12cWelcome = Expect<Equal<W12cWelcomeMessage, neutral.RealtimeGameWelcomeMessage>>;
export type _W12cQuestionItem = Expect<Equal<W12cQuestionItem, neutral.RealtimeGameQuestionItem>>;
export type _W12cQuestion = Expect<Equal<W12cQuestionMessage, neutral.RealtimeGameQuestionMessage>>;
export type _W12cAnswerResult = Expect<Equal<W12cAnswerResultMessage, neutral.RealtimeGameAnswerResultMessage>>;
export type _W12cFinalizeStatus = Expect<Equal<W12cFinalizeStatusMessage, neutral.RealtimeGameFinalizeStatusMessage>>;
export type _W12cTerminated = Expect<Equal<W12cTerminatedMessage, neutral.RealtimeGameTerminatedMessage>>;
export type _W12cError = Expect<Equal<W12cErrorMessage, neutral.RealtimeGameErrorMessage>>;
export type _W12cPong = Expect<Equal<W12cPongMessage, neutral.RealtimeGamePongMessage>>;
export type _W12cServerItem = Expect<Equal<W12cServerItem, neutral.RealtimeGameServerItem>>;
export type _W12cCheckpointAssignable = Expect<Assignable<W12cCheckpoint, neutral.RealtimeGameCheckpoint>>;
export type _W12cCheckpointKeys = Expect<Equal<keyof W12cCheckpoint, keyof neutral.RealtimeGameCheckpoint>>;

export type _W12cReserveRequestAssignable = Expect<Assignable<W12cReserveRequest, neutral.GameCoreReserveRealtimeSessionRequest>>;
export type _W12cReserveRequestKeys = Expect<Equal<keyof W12cReserveRequest, keyof neutral.GameCoreReserveRealtimeSessionRequest>>;
export type _W12cReserveAnswerKey = Expect<Equal<W12cReserveAnswerKey, neutral.GameCoreReserveRealtimeSessionAnswerKey>>;
export type _W12cReserveItem = Expect<Equal<W12cReserveItem, neutral.GameCoreReserveRealtimeSessionItem>>;
export type _W12cReserveResponseAssignable = Expect<Assignable<W12cReserveResponse, neutral.GameCoreReserveRealtimeSessionResponse>>;
export type _W12cReserveResponseKeys = Expect<Equal<keyof W12cReserveResponse, keyof neutral.GameCoreReserveRealtimeSessionResponse>>;
export type _W12cReserveFailure = Expect<Equal<W12cReserveFailure, neutral.GameCoreReserveRealtimeSessionFailure>>;

export type _W12cHelloGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cHelloGuard>, W12cHelloMessage>>;
export type _W12cResumeGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cResumeGuard>, W12cResumeMessage>>;
export type _W12cAnswerGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cAnswerGuard>, W12cAnswerMessage>>;
export type _W12cLeaveGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cLeaveGuard>, W12cLeaveMessage>>;
export type _W12cPingGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cPingGuard>, W12cPingMessage>>;
export type _W12cWelcomeGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cWelcomeGuard>, W12cWelcomeMessage>>;
export type _W12cQuestionGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cQuestionGuard>, W12cQuestionMessage>>;
export type _W12cAnswerResultGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cAnswerResultGuard>, W12cAnswerResultMessage>>;
export type _W12cFinalizeStatusGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cFinalizeStatusGuard>, W12cFinalizeStatusMessage>>;
export type _W12cTerminatedGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cTerminatedGuard>, W12cTerminatedMessage>>;
export type _W12cErrorGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cErrorGuard>, W12cErrorMessage>>;
export type _W12cPongGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cPongGuard>, W12cPongMessage>>;
export type _W12cCheckpointGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cCheckpointGuard>, W12cCheckpoint>>;
export type _W12cReserveRequestGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cReserveRequestGuard>, W12cReserveRequest>>;
export type _W12cReserveResponseGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cReserveResponseGuard>, W12cReserveResponse>>;
export type _W12cReserveFailureGuardNarrows = Expect<Equal<W5lGuarded<typeof W12cReserveFailureGuard>, W12cReserveFailure>>;

// prettier-ignore
// @ts-expect-error — client hello never carries userId (§RT14)
export type _NegW12cHelloUserId = Expect<Equal<keyof neutral.RealtimeGameHelloMessage, keyof neutral.RealtimeGameHelloMessage | "userId">>;
// prettier-ignore
// @ts-expect-error — reserve request never carries userId (§RT14)
export type _NegW12cReserveUserId = Expect<Equal<keyof neutral.GameCoreReserveRealtimeSessionRequest, keyof neutral.GameCoreReserveRealtimeSessionRequest | "userId">>;
// prettier-ignore
// @ts-expect-error — answer-result never exposes correctIndex or explanation
export type _NegW12cAnswerResultKey = Expect<Equal<keyof neutral.RealtimeGameAnswerResultMessage, keyof neutral.RealtimeGameAnswerResultMessage | "correctIndex" | "explanation">>;
