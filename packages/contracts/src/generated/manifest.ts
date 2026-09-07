// AUTO-GENERATED — DO NOT EDIT.
//
// Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
// source in contracts/schema/. Re-run `npm run contracts:generate` after any
// schema change; `npm run contracts:check` fails on drift.


export interface NeutralContractManifestEntry {
  readonly module: string;
  readonly schemaId: string;
  readonly kind: "event-envelope" | "event" | "command" | "query" | "shared";
  readonly name: string;
  readonly version: number;
  readonly compatibility: string | null;
  readonly eventType: string | null;
  readonly transport: string | null;
  readonly legacyTypes: readonly string[];
  readonly defs: readonly string[];
}

export const NEUTRAL_CONTRACT_MANIFEST: readonly NeutralContractManifestEntry[] = [
  {
    "module": "shared/event-envelope.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/shared/event-envelope/v1",
    "kind": "event-envelope",
    "name": "kpss.eventEnvelope",
    "version": 1,
    "compatibility": "tolerant-reader",
    "eventType": null,
    "transport": null,
    "legacyTypes": [
      "EventEnvelope"
    ],
    "defs": [
      "EventEnvelope"
    ]
  },
  {
    "module": "shared/sr-item.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/shared/sr-item/v1",
    "kind": "shared",
    "name": "progress.srItem",
    "version": 1,
    "compatibility": "tolerant-reader",
    "eventType": null,
    "transport": null,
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
    "schemaId": "https://contracts.kpss-os.dev/events/study-session-completed/v1",
    "kind": "event",
    "name": "study.session.completed",
    "version": 1,
    "compatibility": "tolerant-reader",
    "eventType": "study.session.completed",
    "transport": null,
    "legacyTypes": [],
    "defs": [
      "StudySessionCompletedEvent",
      "StudySessionCompletedEventType",
      "StudySessionCompletedPayload"
    ]
  },
  {
    "module": "commands/progress.submit-sr-review.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/commands/progress.submit-sr-review/v1",
    "kind": "command",
    "name": "progress.submitSrReview",
    "version": 1,
    "compatibility": "tolerant-reader",
    "eventType": null,
    "transport": "POST /v1/reviews/submit",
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
    "schemaId": "https://contracts.kpss-os.dev/queries/progress.get-due-reviews-summary/v1",
    "kind": "query",
    "name": "progress.getDueReviewsSummary",
    "version": 1,
    "compatibility": "tolerant-reader",
    "eventType": null,
    "transport": "GET /v1/reviews/due",
    "legacyTypes": [
      "DueReviewsSummaryDto"
    ],
    "defs": [
      "GetDueReviewsSummaryRequest",
      "GetDueReviewsSummaryResponse"
    ]
  }
] as const;
