// AUTO-GENERATED — DO NOT EDIT.
//
// Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
// source in contracts/schema/. Re-run `npm run contracts:generate` after any
// schema change; `npm run contracts:check` fails on drift or orphan output.

export interface NeutralContractManifestEntry {
  readonly module: string;
  readonly schemaId: string;
  readonly kind: "event-envelope" | "event" | "command" | "query" | "shared";
  readonly name: string;
  readonly version: number;
  readonly compatibility: string | null;
  readonly milestone: string | null;
  readonly eventType: string | null;
  readonly envelopeMajor: number | null;
  readonly enrichedType: string | null;
  readonly transport: string | null;
  readonly retrySafety: string | null;
  readonly legacyTypes: readonly string[];
  readonly defs: readonly string[];
}

export const NEUTRAL_CONTRACT_MANIFEST: readonly NeutralContractManifestEntry[] = [
  {
    "module": "shared/event-envelope.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/shared/event-envelope.v1.json",
    "kind": "event-envelope",
    "name": "kpss.eventEnvelope",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "M9.2",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": "EnrichedEventEnvelope",
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [
      "EventEnvelope"
    ],
    "defs": [
      "EnrichedEventEnvelope",
      "EventEnvelope"
    ]
  },
  {
    "module": "shared/sr-item.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/shared/sr-item.v1.json",
    "kind": "shared",
    "name": "progress.srItem",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [
      "SrItemDto"
    ],
    "defs": [
      "SrItem",
      "SrItemStatus",
      "SrRefType",
      "SrStep"
    ]
  },
  {
    "module": "events/study-session-completed.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/study-session-completed.v1.json",
    "kind": "event",
    "name": "study.session.completed",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "study.session.completed",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "StudySessionCompletedEnvelopeVersion",
      "StudySessionCompletedEvent",
      "StudySessionCompletedEventType",
      "StudySessionCompletedPayload"
    ]
  },
  {
    "module": "events/study-session-completed.v2.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/study-session-completed.v2.json",
    "kind": "event",
    "name": "study.session.completed",
    "version": 2,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "study.session.completed",
    "envelopeMajor": 2,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "StudySessionCompletedV2EnvelopeVersion",
      "StudySessionCompletedV2Event",
      "StudySessionCompletedV2EventType",
      "StudySessionCompletedV2Payload",
      "StudySessionCurriculumKeyV2"
    ]
  },
  {
    "module": "commands/progress.submit-sr-review.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/commands/progress.submit-sr-review.v1.json",
    "kind": "command",
    "name": "progress.submitSrReview",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "POST /v1/reviews/submit",
    "retrySafety": "NOT GUARANTEED by this M9.1 contract. The current progress-api route (recordReview) inserts an sr_reviews history row and advances the SR ladder on every call; there is no request key and no (sr_item_id, day) uniqueness constraint, so a retried request re-applies. A dedicated idempotency mechanism is future work and is not owned by M9.1.",
    "legacyTypes": [
      "SubmitSrReviewRequest",
      "SubmitSrReviewResponse"
    ],
    "defs": [
      "SrReviewResult",
      "SrStatusAfterReview",
      "SubmitSrReviewRequest",
      "SubmitSrReviewResponse"
    ]
  },
  {
    "module": "queries/progress.get-due-reviews-summary.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/progress.get-due-reviews-summary.v1.json",
    "kind": "query",
    "name": "progress.getDueReviewsSummary",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/reviews/due",
    "retrySafety": null,
    "legacyTypes": [
      "DueReviewsSummaryDto"
    ],
    "defs": [
      "GetDueReviewsSummaryRequest",
      "GetDueReviewsSummaryResponse"
    ]
  }
] as const;
