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
