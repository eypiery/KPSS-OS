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

import type { EventEnvelope as LegacyEventEnvelope } from "./events.js";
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

// --- event envelope (compatibility shape, pre-M9.2) --------------------------

// The legacy envelope is generic (`EventEnvelope<T = unknown>`); the neutral
// envelope pins the payload slot to `unknown`. They must be identical at that
// instantiation.
export type _EventEnvelope = Expect<Equal<LegacyEventEnvelope<unknown>, neutral.EventEnvelope>>;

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
