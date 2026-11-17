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
    "module": "shared/exam-catalog.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/shared/exam-catalog.v1.json",
    "kind": "shared",
    "name": "examCatalog.examVersion",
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
      "ExamDefinition",
      "ExamVersion",
      "ExamVersionSection"
    ]
  },
  {
    "module": "shared/curriculum.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/shared/curriculum.v1.json",
    "kind": "shared",
    "name": "curriculum.curriculumVersion",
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
      "CurriculumSubject",
      "CurriculumTopic",
      "CurriculumVersion"
    ]
  },
  {
    "module": "shared/preparation.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/shared/preparation.v1.json",
    "kind": "shared",
    "name": "preparation.preparation",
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
      "Preparation",
      "PreparationOrigin"
    ]
  },
  {
    "module": "shared/knowledge-engine.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/shared/knowledge-engine.v1.json",
    "kind": "shared",
    "name": "knowledgeEngine.publishedArtifact",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W5-C",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "KeArtifactKind",
      "KeAuthoringOp",
      "KeAuthoringTable",
      "KeBlockPlane",
      "KeConceptLifecycleOp",
      "KeContentVersionOrigin",
      "KeLowerUuid",
      "KePublishedArtifactBody",
      "KePublishedAtSource",
      "KePublishedBlockBody",
      "KePublishedBlockFactRef",
      "KePublishedConceptBody",
      "KePublishedFactNodeBody",
      "KePublishedPageBlock",
      "KePublishedPageBody",
      "KeResolutionMode",
      "KeReviewOutcome",
      "KeRfcStage",
      "KeRole",
      "KeSemver",
      "KeSha256Hex",
      "KeStatus",
      "KeSubject",
      "KeValidationResultKind",
      "KeVolatilityTier"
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
    "module": "events/study-session-changed.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/study-session-changed.v1.json",
    "kind": "event",
    "name": "study.session.changed",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "study.session.changed",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "StudySessionChangedAggregateType",
      "StudySessionChangedCurriculumKey",
      "StudySessionChangedEnvelopeVersion",
      "StudySessionChangedEvent",
      "StudySessionChangedEventType",
      "StudySessionChangedPayload"
    ]
  },
  {
    "module": "events/planner-day-changed.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/planner-day-changed.v1.json",
    "kind": "event",
    "name": "planner.day.changed",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "planner.day.changed",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "PlannerDayChangedAggregateType",
      "PlannerDayChangedEnvelopeVersion",
      "PlannerDayChangedEvent",
      "PlannerDayChangedEventType",
      "PlannerDayState",
      "PlannerPhase",
      "PlannerTaskState",
      "PlannerTaskStatus",
      "PlannerTaskType"
    ]
  },
  {
    "module": "events/assessment-exam-changed.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/assessment-exam-changed.v1.json",
    "kind": "event",
    "name": "assessment.exam.changed",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "assessment.exam.changed",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "AssessmentExamChangedAggregateType",
      "AssessmentExamChangedEnvelopeVersion",
      "AssessmentExamChangedEvent",
      "AssessmentExamChangedEventType",
      "AssessmentExamLiveState",
      "AssessmentExamState",
      "AssessmentExamSubjectResult",
      "AssessmentExamTombstone",
      "AssessmentExamType"
    ]
  },
  {
    "module": "events/review-item-changed.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/review-item-changed.v1.json",
    "kind": "event",
    "name": "review.item.changed",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "review.item.changed",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "ReviewItemChangedAggregateType",
      "ReviewItemChangedEnvelopeVersion",
      "ReviewItemChangedEvent",
      "ReviewItemChangedEventType",
      "ReviewItemLiveState",
      "ReviewItemState",
      "ReviewItemTombstone"
    ]
  },
  {
    "module": "events/insight-changed.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/insight-changed.v1.json",
    "kind": "event",
    "name": "insight.changed",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "insight.changed",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "InsightChangedAggregateType",
      "InsightChangedEnvelopeVersion",
      "InsightChangedEvent",
      "InsightChangedEventType",
      "InsightLiveState",
      "InsightSeverity",
      "InsightState",
      "InsightStatus",
      "InsightTombstone",
      "InsightType"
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
    "module": "events/account-deletion-cancelled.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/account-deletion-cancelled.v1.json",
    "kind": "event",
    "name": "account.deletion_cancelled",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "account.deletion_cancelled",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "AccountDeletionCancelledEnvelopeVersion",
      "AccountDeletionCancelledEvent",
      "AccountDeletionCancelledEventType",
      "AccountDeletionCancelledPayload"
    ]
  },
  {
    "module": "events/account-restrictions-changed.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/account-restrictions-changed.v1.json",
    "kind": "event",
    "name": "account.restrictions.changed",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "account.restrictions.changed",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "AccountRestriction",
      "AccountRestrictionChange",
      "AccountRestrictionsChangedEnvelopeVersion",
      "AccountRestrictionsChangedEvent",
      "AccountRestrictionsChangedEventType",
      "AccountRestrictionsChangedPayload"
    ]
  },
  {
    "module": "events/exam-version-published.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/exam-version-published.v1.json",
    "kind": "event",
    "name": "examCatalog.examVersionPublished",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "examCatalog.examVersionPublished",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "ExamVersionPublishedEnvelopeVersion",
      "ExamVersionPublishedEvent",
      "ExamVersionPublishedEventType",
      "ExamVersionPublishedPayload"
    ]
  },
  {
    "module": "events/curriculum-version-published.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/curriculum-version-published.v1.json",
    "kind": "event",
    "name": "curriculum.curriculumVersionPublished",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "curriculum.curriculumVersionPublished",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "CurriculumVersionPublishedEnvelopeVersion",
      "CurriculumVersionPublishedEvent",
      "CurriculumVersionPublishedEventType",
      "CurriculumVersionPublishedPayload"
    ]
  },
  {
    "module": "events/preparation-created.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/preparation-created.v1.json",
    "kind": "event",
    "name": "preparation.preparationCreated",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": "preparation.preparationCreated",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "PreparationCreatedEnvelopeVersion",
      "PreparationCreatedEvent",
      "PreparationCreatedEventType",
      "PreparationCreatedPayload"
    ]
  },
  {
    "module": "events/knowledge-engine-legacy-mutation-recorded.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/knowledge-engine-legacy-mutation-recorded.v1.json",
    "kind": "event",
    "name": "knowledge_engine.legacy.mutation_recorded",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W5-C",
    "eventType": "knowledge_engine.legacy.mutation_recorded",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "KeLegacyFactFailureCode",
      "KeLegacyMutationActor",
      "KeLegacyMutationAggregateId",
      "KeLegacyMutationAggregateType",
      "KeLegacyMutationEffect",
      "KeLegacyMutationPayload",
      "KeLegacyMutationProducer",
      "KeLegacyMutationPublication",
      "KeLegacyMutationRecordedEnvelopeVersion",
      "KeLegacyMutationRecordedEvent",
      "KeLegacyMutationRecordedEventType",
      "KeLegacyValidationResult"
    ]
  },
  {
    "module": "events/knowledge-engine-content-version-published.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/knowledge-engine-content-version-published.v1.json",
    "kind": "event",
    "name": "knowledge_engine.content_version.published",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W5-C",
    "eventType": "knowledge_engine.content_version.published",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "KeContentVersionPublishedAggregateType",
      "KeContentVersionPublishedEnvelopeVersion",
      "KeContentVersionPublishedEvent",
      "KeContentVersionPublishedEventType",
      "KeContentVersionPublishedPayload"
    ]
  },
  {
    "module": "events/question-bank-question-version-published.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/events/question-bank-question-version-published.v1.json",
    "kind": "event",
    "name": "question_bank.question_version.published",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W5-L",
    "eventType": "question_bank.question_version.published",
    "envelopeMajor": 1,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "QuestionBankPublishedOption",
      "QuestionBankPublishedQuestionBody",
      "QuestionBankQuestionOrigin",
      "QuestionBankQuestionVersionPublishedAggregateType",
      "QuestionBankQuestionVersionPublishedEnvelopeVersion",
      "QuestionBankQuestionVersionPublishedEvent",
      "QuestionBankQuestionVersionPublishedEventType",
      "QuestionBankQuestionVersionPublishedPayload",
      "QuestionBankSha256Hex"
    ]
  },
  {
    "module": "shared/question-delivery.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/shared/question-delivery.v1.json",
    "kind": "shared",
    "name": "questionBank.questionDelivery",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W5-M",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "AttemptServingQuestionSnapshot",
      "KeAssessmentLearnerEdge",
      "KeAssessmentLearnerEdgeType",
      "KeAssessmentLearnerOption",
      "KeAssessmentLearnerProjection",
      "LearnerQuestionArtifact",
      "SecureGradingAnswerKey",
      "SecureGradingArtifact"
    ]
  },
  {
    "module": "shared/knowledge-engine-delivery.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/shared/knowledge-engine-delivery.v1.json",
    "kind": "shared",
    "name": "knowledgeEngine.deliveryProjection",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W6-C",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "KeDeliveryBlockBody",
      "KeDeliveryBody",
      "KeDeliveryPageBody",
      "KeDeliveryProjectionVersion",
      "KeDeliveryResolvedBlock"
    ]
  },
  {
    "module": "shared/content-delivery.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/shared/content-delivery.v1.json",
    "kind": "shared",
    "name": "contentDelivery.generation",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W6-C",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": null,
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "DeliveryArtifactKind",
      "DeliveryBackboneCursor",
      "DeliveryBackboneCursors",
      "DeliveryCatalogArtifact",
      "DeliveryCatalogSubject",
      "DeliveryCatalogTopic",
      "DeliveryContentVersion",
      "DeliveryEntryStatus",
      "DeliveryGamePoolAnswerShape",
      "DeliveryGamePoolExplanation",
      "DeliveryGamePoolExplanationKind",
      "DeliveryGamePoolItem",
      "DeliveryManifest",
      "DeliveryManifestEntry",
      "DeliveryManifestOrigin",
      "DeliveryManifestSources",
      "DeliveryManifestVersion",
      "DeliveryPointer",
      "DeliveryPointerVersion",
      "DeliverySecureGamePoolArtifact",
      "DeliverySha256Hex",
      "DeliveryTopicArtifact",
      "DeliveryTopicSection",
      "DeliveryVisibility",
      "KeContentVersionDeliveryArtifact",
      "LearnerQuestionDeliveryArtifact"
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
    "module": "commands/exam-catalog.publish-exam-version.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/commands/exam-catalog.publish-exam-version.v1.json",
    "kind": "command",
    "name": "examCatalog.publishExamVersion",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND — W3-A is contract-only (MIGRATION_ROADMAP §M13, execution-governance §M8.1). Target owner: Spring Exam Catalog (§M13.5), which does not exist yet.",
    "retrySafety": "NOT GUARANTEED by this contract-only slice. Idempotency semantics belong to the Exam Catalog persistence slice (W3-C), which does not exist yet.",
    "legacyTypes": [],
    "defs": [
      "PublishExamVersionRequest",
      "PublishExamVersionResponse"
    ]
  },
  {
    "module": "commands/curriculum.publish-curriculum-version.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/commands/curriculum.publish-curriculum-version.v1.json",
    "kind": "command",
    "name": "curriculum.publishCurriculumVersion",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND — W3-A is contract-only (MIGRATION_ROADMAP §M13, execution-governance §M8.1). Target owner: Spring Curriculum Registry (§M13.5), which does not exist yet.",
    "retrySafety": "NOT GUARANTEED by this contract-only slice. Idempotency and the node-for-node legacy reconciliation (§M13.2) belong to the Curriculum Registry persistence slice (W3-B), which does not exist yet.",
    "legacyTypes": [],
    "defs": [
      "PublishCurriculumVersionRequest",
      "PublishCurriculumVersionResponse"
    ]
  },
  {
    "module": "commands/preparation.create-preparation.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/commands/preparation.create-preparation.v1.json",
    "kind": "command",
    "name": "preparation.createPreparation",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND — W3-A is contract-only (MIGRATION_ROADMAP §M13, execution-governance §M8.1). Target owner: Spring Preparation (§M13.5), which does not exist yet.",
    "retrySafety": "NOT GUARANTEED by this contract-only slice. Deterministic-ID idempotency for the migration_baseline case (§M13.4) belongs to the Preparation persistence/backfill slice (W3-D), which does not exist yet.",
    "legacyTypes": [],
    "defs": [
      "CreatePreparationRequest",
      "CreatePreparationResponse"
    ]
  },
  {
    "module": "commands/question-bank.create-question.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/commands/question-bank.create-question.v1.json",
    "kind": "command",
    "name": "questionBank.createQuestion",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W5-L",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND (Wave 5) — in-process application port of the Spring Question Bank module (QuestionBankAuthoringService). No HTTP route. The actor is the authenticated principal supplied by the caller's transport, never a payload field.",
    "retrySafety": "Fail closed, never duplicated: `questionId` is caller-supplied, so a replay of an applied create is refused with QUESTION_ALREADY_EXISTS and writes nothing.",
    "legacyTypes": [],
    "defs": [
      "QuestionBankCommandFailureCode",
      "QuestionBankCreateQuestionRequest",
      "QuestionBankCreateQuestionResponse",
      "QuestionBankDifficulty",
      "QuestionBankDraft",
      "QuestionBankDraftOption",
      "QuestionBankExamMapping",
      "QuestionBankLowerUuid",
      "QuestionBankRationaleReleasePolicy",
      "QuestionBankStatus",
      "QuestionBankSubject"
    ]
  },
  {
    "module": "commands/question-bank.revise-question.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/commands/question-bank.revise-question.v1.json",
    "kind": "command",
    "name": "questionBank.reviseQuestion",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W5-L",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND (Wave 5) — in-process application port of the Spring Question Bank module (QuestionBankAuthoringService). No HTTP route. The actor is the authenticated principal supplied by the caller's transport, never a payload field.",
    "retrySafety": "Fail closed, never duplicated: a replay names a `basedOnRevision` that is no longer the latest and is refused with STALE_STATE.",
    "legacyTypes": [],
    "defs": [
      "QuestionBankReviseQuestionRequest",
      "QuestionBankReviseQuestionResponse"
    ]
  },
  {
    "module": "commands/question-bank.submit-question-for-review.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/commands/question-bank.submit-question-for-review.v1.json",
    "kind": "command",
    "name": "questionBank.submitQuestionForReview",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W5-L",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND (Wave 5) — in-process application port of the Spring Question Bank module (QuestionBankAuthoringService). No HTTP route. The actor is the authenticated principal supplied by the caller's transport, never a payload field.",
    "retrySafety": "Fail closed, never duplicated: a replay finds the status already moved and is refused with ILLEGAL_TRANSITION.",
    "legacyTypes": [],
    "defs": [
      "QuestionBankSubmitQuestionForReviewRequest",
      "QuestionBankSubmitQuestionForReviewResponse"
    ]
  },
  {
    "module": "commands/question-bank.review-question.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/commands/question-bank.review-question.v1.json",
    "kind": "command",
    "name": "questionBank.reviewQuestion",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W5-L",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND (Wave 5) — in-process application port of the Spring Question Bank module (QuestionBankAuthoringService). No HTTP route. The actor is the authenticated principal supplied by the caller's transport, never a payload field.",
    "retrySafety": "Fail closed, never duplicated: a replay finds the status already moved out of `review` and is refused with ILLEGAL_TRANSITION; the review id is minted by the service.",
    "legacyTypes": [],
    "defs": [
      "QuestionBankReviewOutcome",
      "QuestionBankReviewQuestionRequest",
      "QuestionBankReviewQuestionResponse"
    ]
  },
  {
    "module": "commands/question-bank.publish-question.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/commands/question-bank.publish-question.v1.json",
    "kind": "command",
    "name": "questionBank.publishQuestion",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W5-L",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND (Wave 5) — in-process application port of the Spring Question Bank module (QuestionBankAuthoringService). No HTTP route. The actor is the authenticated principal supplied by the caller's transport, never a payload field.",
    "retrySafety": "Fail closed, never duplicated: a replay finds the status already `published` and is refused with ILLEGAL_TRANSITION; two concurrent publishes of one approval produce exactly one version (the loser is refused, nothing written).",
    "legacyTypes": [],
    "defs": [
      "QuestionBankPublishQuestionRequest",
      "QuestionBankPublishQuestionResponse"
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
  },
  {
    "module": "queries/progress.get-study-session-snapshot.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/progress.get-study-session-snapshot.v1.json",
    "kind": "query",
    "name": "progress.getStudySessionSnapshot",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/internal/progress/study-sessions/snapshot — internal service-authenticated callers only (the existing Progress internal-route workload authentication); never a browser, BFF or end-user route. The neutral contract does not fix an HTTP status: the transport adapter maps GetStudySessionSnapshotFailureCode to the repository's error taxonomy.",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetStudySessionSnapshotFailureCode",
      "GetStudySessionSnapshotRequest",
      "GetStudySessionSnapshotResponse",
      "StudySessionSnapshotItem"
    ]
  },
  {
    "module": "queries/planner.get-day-snapshot.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/planner.get-day-snapshot.v1.json",
    "kind": "query",
    "name": "planner.getDaySnapshot",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/internal/planner/days/snapshot?userId=&cursor=&limit= — internal service-authenticated callers only (the Planner internal-route workload authentication; caller `read-api` registered in PLANNER_SERVICE_AUTH_CALLERS_JSON); never a browser, BFF or end-user route. The neutral contract does not fix an HTTP status: the transport adapter maps GetPlannerDaySnapshotFailureCode to the repository's error taxonomy.",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetPlannerDaySnapshotFailureCode",
      "GetPlannerDaySnapshotRequest",
      "GetPlannerDaySnapshotResponse"
    ]
  },
  {
    "module": "queries/assessment.get-exam-snapshot.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/assessment.get-exam-snapshot.v1.json",
    "kind": "query",
    "name": "assessment.getExamSnapshot",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/internal/exams/snapshot?userId=&cursor=&limit= — internal service-authenticated callers only (the Exams internal-route workload authentication; caller `read-api` registered in EXAMS_SERVICE_AUTH_CALLERS_JSON); never a browser, BFF or end-user route. The neutral contract does not fix an HTTP status: the transport adapter maps GetAssessmentExamSnapshotFailureCode to the repository's error taxonomy.",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetAssessmentExamSnapshotFailureCode",
      "GetAssessmentExamSnapshotRequest",
      "GetAssessmentExamSnapshotResponse"
    ]
  },
  {
    "module": "queries/progress.get-review-item-snapshot.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/progress.get-review-item-snapshot.v1.json",
    "kind": "query",
    "name": "progress.getReviewItemSnapshot",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/internal/progress/review-items/snapshot?userId=&cursor=&limit= — internal service-authenticated callers only (the existing Progress internal-route workload authentication; caller `read-api` registered in PROGRESS_SERVICE_AUTH_CALLERS_JSON); never a browser, BFF or end-user route. The neutral contract does not fix an HTTP status: the transport adapter maps GetReviewItemSnapshotFailureCode to the repository's error taxonomy.",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetReviewItemSnapshotFailureCode",
      "GetReviewItemSnapshotRequest",
      "GetReviewItemSnapshotResponse"
    ]
  },
  {
    "module": "queries/analytics.get-insight-snapshot.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/analytics.get-insight-snapshot.v1.json",
    "kind": "query",
    "name": "analytics.getInsightSnapshot",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/internal/insights/snapshot?userId=&cursor=&limit= — internal service-authenticated callers only (the Analytics internal-route workload authentication; caller `read-api` registered in ANALYTICS_SERVICE_AUTH_CALLERS_JSON); never a browser, BFF or end-user route. The neutral contract does not fix an HTTP status: the transport adapter maps GetInsightSnapshotFailureCode to the repository's error taxonomy.",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetInsightSnapshotFailureCode",
      "GetInsightSnapshotRequest",
      "GetInsightSnapshotResponse"
    ]
  },
  {
    "module": "queries/exam-catalog.get-exam-version.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/exam-catalog.get-exam-version.v1.json",
    "kind": "query",
    "name": "examCatalog.getExamVersion",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND — W3-A is contract-only (MIGRATION_ROADMAP §M13, execution-governance §M8.1).",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetExamVersionRequest",
      "GetExamVersionResponse"
    ]
  },
  {
    "module": "queries/curriculum.get-curriculum-version.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/curriculum.get-curriculum-version.v1.json",
    "kind": "query",
    "name": "curriculum.getCurriculumVersion",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND — W3-A is contract-only (MIGRATION_ROADMAP §M13, execution-governance §M8.1).",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetCurriculumVersionRequest",
      "GetCurriculumVersionResponse"
    ]
  },
  {
    "module": "queries/preparation.get-preparation.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/preparation.get-preparation.v1.json",
    "kind": "query",
    "name": "preparation.getPreparation",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND — W3-A is contract-only (MIGRATION_ROADMAP §M13, execution-governance §M8.1).",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetPreparationRequest",
      "GetPreparationResponse"
    ]
  },
  {
    "module": "queries/preparation.get-selected-preparation.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/preparation.get-selected-preparation.v1.json",
    "kind": "query",
    "name": "preparation.getSelectedPreparation",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/internal/preparation/selected — internal only: BOTH the explicitly allowlisted BFF workload (caller `core`, the existing M9.5 Stage-1 pair-credential workload authentication) AND the delegated end user's own Supabase JWT (`Authorization: Bearer`), verified directly by the resource owner (§SEC12); the subject is only that verified `sub`. The request is exact-empty: any query parameter or body is refused (VALIDATION). Never a browser, end-user-direct or other-workload route. Bound by the owner decision W3-OWN-4 (decided 2026-11-11 by delegated owner authority). The neutral contract does not fix an HTTP status: the transport adapter maps GetSelectedPreparationFailureCode to the repository's error taxonomy (NO_SELECTED_PREPARATION -> NOT_FOUND).",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetSelectedPreparationFailureCode",
      "GetSelectedPreparationRequest",
      "GetSelectedPreparationResponse"
    ]
  },
  {
    "module": "queries/preparation.get-migrated-baseline-preparation.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/preparation.get-migrated-baseline-preparation.v1.json",
    "kind": "query",
    "name": "preparation.getMigratedBaselinePreparation",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/internal/preparation/migrated-baseline?userId=<uuid> — internal, workload-authenticated callers only (the existing M9.5 Stage-1 pair-credential workload authentication) AND only the explicitly allowlisted Read API workload; never a browser, BFF or end-user route. The neutral contract does not fix an HTTP status: the transport adapter maps GetMigratedBaselinePreparationFailureCode to the repository's error taxonomy (NO_MIGRATED_BASELINE_PREPARATION -> NOT_FOUND, MIGRATION_BASELINE_INTEGRITY_VIOLATION -> CONFLICT).",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetMigratedBaselinePreparationFailureCode",
      "GetMigratedBaselinePreparationRequest",
      "GetMigratedBaselinePreparationResponse",
      "MigratedBaselinePreparationOrigin"
    ]
  },
  {
    "module": "queries/account.get-materialization-eligibility.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/account.get-materialization-eligibility.v1.json",
    "kind": "query",
    "name": "account.getMaterializationEligibility",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/internal/account-lifecycle/materialization-eligibility?userId=<uuid> — internal, workload-authenticated callers only (the existing M9.5 Stage-1 pair-credential workload authentication) AND only the explicitly allowlisted Read API workload; never a browser, BFF or end-user route. The neutral contract does not fix an HTTP status: the transport adapter maps GetMaterializationEligibilityFailureCode to the repository's error taxonomy (MATERIALIZATION_NOT_ELIGIBLE -> CONFLICT, MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED -> NOT_FOUND).",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetMaterializationEligibilityFailureCode",
      "GetMaterializationEligibilityRequest",
      "GetMaterializationEligibilityResponse"
    ]
  },
  {
    "module": "queries/read-api.get-learner-home.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/read-api.get-learner-home.v1.json",
    "kind": "query",
    "name": "readApi.getLearnerHome",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/internal/learner-home?userId= — internal service-authenticated callers only (the read-api internal-route workload authentication; caller `core`, the BFF); never a browser or end-user route. The neutral contract does not fix an HTTP status: the transport adapter maps failures to the repository's error taxonomy.",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetLearnerHomeRequest",
      "GetLearnerHomeResponse",
      "LearnerHomeActiveInsight",
      "LearnerHomeActiveInsightTile",
      "LearnerHomeAtRiskTopic",
      "LearnerHomeAtRiskTopicsTile",
      "LearnerHomeDisciplineScoreTile",
      "LearnerHomeExamTrend",
      "LearnerHomeExamTrendTile",
      "LearnerHomeProgramStart",
      "LearnerHomeProgramStartTile",
      "LearnerHomeReadyTile",
      "LearnerHomeReviewQueueCountTile",
      "LearnerHomeSourceFreshness",
      "LearnerHomeSourceName",
      "LearnerHomeStreakTile",
      "LearnerHomeStreamState",
      "LearnerHomeTask",
      "LearnerHomeTileStatus",
      "LearnerHomeTiles",
      "LearnerHomeTodayTasksTile",
      "LearnerHomeWarmingTile",
      "LearnerHomeWeekSummary",
      "LearnerHomeWeekSummaryTile"
    ]
  },
  {
    "module": "queries/migration.get-legacy-learner-state-evidence.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/migration.get-legacy-learner-state-evidence.v1.json",
    "kind": "query",
    "name": "migration.getLegacyLearnerStateEvidence",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": null,
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/internal/{progress|planner|exams}/learner-state-evidence?afterUserId=&limit= — served by each legacy learner-state owner; internal workload-authenticated callers only (the owner's Stage-1 pair-credential registry) AND only the allowlisted Preparation migration workload `platform-preparation`; that workload's credential unlocks NO other internal route of the owner (central service-core ceiling). Never a browser, BFF or end-user route. A malformed `afterUserId` / `limit` is a VALIDATION failure; the contract defines no typed failure and fixes no HTTP status.",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "GetLegacyLearnerStateEvidenceRequest",
      "GetLegacyLearnerStateEvidenceResponse",
      "LegacyLearnerStateDataset",
      "LegacyLearnerStateEvidence",
      "LegacyLearnerStateOwner"
    ]
  },
  {
    "module": "queries/knowledge-engine.get-authoring-snapshot.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/knowledge-engine.get-authoring-snapshot.v1.json",
    "kind": "query",
    "name": "knowledgeEngine.getAuthoringSnapshot",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W5-C",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND (Wave 5). The Core CLI exporter writes the pages to an operator-supplied directory; the Spring backfill reads them through `LegacyAuthoringSnapshotSource` (file adapter). No HTTP route, no cross-runtime database connection. A malformed request is a VALIDATION failure; `SNAPSHOT_STALE` / `INVALID_CURSOR` are the typed failures.",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "KeAuthoringSnapshotFailureCode",
      "KeGetAuthoringSnapshotRequest",
      "KeGetAuthoringSnapshotResponse"
    ]
  },
  {
    "module": "queries/knowledge-engine.get-concept-usability.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/knowledge-engine.get-concept-usability.v1.json",
    "kind": "query",
    "name": "knowledgeEngine.getConceptUsability",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W5-C",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "NOT BOUND (Wave 5). In-process query port of the Spring KE module, consumed by the Curriculum ConceptCatalogView adapter through contract types only. No HTTP route. A malformed request is a VALIDATION failure; `SHADOW_NOT_READY` is the typed failure.",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "KeConceptUsability",
      "KeConceptUsabilityFailureCode",
      "KeConceptUsabilityVerdict",
      "KeGetConceptUsabilityRequest",
      "KeGetConceptUsabilityResponse"
    ]
  },
  {
    "module": "queries/knowledge-engine.get-content-version-delivery.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/knowledge-engine.get-content-version-delivery.v1.json",
    "kind": "query",
    "name": "knowledgeEngine.getContentVersionDelivery",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W6-C",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/internal/knowledge-engine/content-versions/{contentVersionId}/delivery (platform-app, W6-S) — internal, workload-authenticated (M9.5 Stage-1 pair credential) and ONLY the allowlisted caller `content-api`; every other caller, including `stage0-legacy`, gets the same 403 FORBIDDEN, authorized before the path id is parsed; `Cache-Control: no-store`. OFF BY DEFAULT: registered only when `kpss.platform.knowledgeengine.delivery-route.enabled=true`. The neutral contract fixes the failure CODES; the adapter maps NOT_FOUND → 404, NOT_DELIVERABLE → 422, FORBIDDEN → 403 and INTEGRITY_FAILURE → a fail-closed 5xx server error. A malformed id is a VALIDATION failure, not a contract code.",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "KeContentVersionDeliveryFailureCode",
      "KeGetContentVersionDeliveryRequest",
      "KeGetContentVersionDeliveryResponse"
    ]
  },
  {
    "module": "queries/question-bank.get-learner-question-artifact.v1.json",
    "schemaId": "https://contracts.kpss-os.dev/schema/queries/question-bank.get-learner-question-artifact.v1.json",
    "kind": "query",
    "name": "questionBank.getLearnerQuestionArtifact",
    "version": 1,
    "compatibility": "tolerant-reader",
    "milestone": "W6-C",
    "eventType": null,
    "envelopeMajor": null,
    "enrichedType": null,
    "transport": "GET /v1/internal/question-bank/question-versions/{questionVersionId}/learner-artifact (platform-app, W6-T) — internal, workload-authenticated (M9.5 Stage-1 pair credential) and ONLY the allowlisted caller `content-api`; every other caller, including `stage0-legacy`, gets the same 403 FORBIDDEN, authorized before the path id is parsed; `Cache-Control: no-store`. OFF BY DEFAULT: registered only when `kpss.platform.questionbank.learner-artifact-route.enabled=true`. Failure mapping: NOT_FOUND → 404, FORBIDDEN → 403. A malformed id is a VALIDATION failure, not a contract code.",
    "retrySafety": null,
    "legacyTypes": [],
    "defs": [
      "QuestionBankGetLearnerQuestionArtifactRequest",
      "QuestionBankGetLearnerQuestionArtifactResponse",
      "QuestionBankLearnerQuestionArtifactFailureCode"
    ]
  }
] as const;
