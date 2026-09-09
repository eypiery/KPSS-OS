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
    "module": "shared/account-standing.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/shared/account-standing.v1.json",
    "kind": "shared",
    "name": "account.standing",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "AccountStanding",
      "AccountStandingState"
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
    "module": "events/account-registered.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/account-registered.v1.json",
    "kind": "event",
    "name": "account.registered",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "account.registered",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "AccountRegisteredEnvelopeVersion",
      "AccountRegisteredEvent",
      "AccountRegisteredEventType",
      "AccountRegisteredPayload"
    ]
  },
  {
    "module": "events/account-status-changed.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/account-status-changed.v1.json",
    "kind": "event",
    "name": "account.status.changed",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "account.status.changed",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "AccountStatusChange",
      "AccountStatusChangedEnvelopeVersion",
      "AccountStatusChangedEvent",
      "AccountStatusChangedEventType",
      "AccountStatusChangedPayload"
    ]
  },
  {
    "module": "events/account-deletion-requested.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/account-deletion-requested.v1.json",
    "kind": "event",
    "name": "account.deletion_requested",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "account.deletion_requested",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "AccountDeletionRequestedEnvelopeVersion",
      "AccountDeletionRequestedEvent",
      "AccountDeletionRequestedEventType",
      "AccountDeletionRequestedPayload"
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
    "module": "commands/account.request-deletion.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/commands/account.request-deletion.v1.json",
    "kind": "command",
    "name": "account.requestAccountDeletion",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND — W2-A is contract-only (MIGRATION_ROADMAP §M12.4 Stage 1). Target owner: Spring Account Lifecycle (§FTA6). Self-service: the subject is the authenticated principal; this command never accepts a client-supplied target user id.",
    "retrySafety": "NOT GUARANTEED by this Stage-1 contract. Command acceptance, immutable audited-transition, and idempotency semantics are owned by the Wave 2 Account Lifecycle domain implementation (§M12.4 Stage 2+), which does not exist yet. Whether a `pending_deletion` request can be cancelled is an open Account Lifecycle domain rule (§M12.4).",
    "legacyTypes": [],
    "defs": [
      "RequestAccountDeletionResponse"
    ]
  },
  {
    "module": "commands/account.suspend.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/commands/account.suspend.v1.json",
    "kind": "command",
    "name": "account.suspendAccount",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND — W2-A is contract-only (MIGRATION_ROADMAP §M12.4 Stage 1). Target owner: Spring Account Lifecycle (§FTA6). Administrative: authorization is a scoped staff capability verified by the target context, never a client-trusted claim.",
    "retrySafety": "NOT GUARANTEED by this Stage-1 contract. Command acceptance, immutable audited-transition, and idempotency semantics are owned by the Wave 2 Account Lifecycle domain implementation (§M12.4 Stage 2+), which does not exist yet.",
    "legacyTypes": [],
    "defs": [
      "SuspendAccountRequest",
      "SuspendAccountResponse"
    ]
  },
  {
    "module": "commands/account.reactivate.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/commands/account.reactivate.v1.json",
    "kind": "command",
    "name": "account.reactivateAccount",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND — W2-A is contract-only (MIGRATION_ROADMAP §M12.4 Stage 1). Target owner: Spring Account Lifecycle (§FTA6). Administrative: authorization is a scoped staff capability verified by the target context, never a client-trusted claim.",
    "retrySafety": "NOT GUARANTEED by this Stage-1 contract. Command acceptance, immutable audited-transition, and idempotency semantics are owned by the Wave 2 Account Lifecycle domain implementation (§M12.4 Stage 2+), which does not exist yet. Whether a `terminated` account can ever be reactivated is an open Account Lifecycle domain rule (§M12.4).",
    "legacyTypes": [],
    "defs": [
      "ReactivateAccountRequest",
      "ReactivateAccountResponse"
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
