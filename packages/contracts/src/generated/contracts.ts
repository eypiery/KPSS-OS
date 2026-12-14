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
 * The canonical account-standing state machine values (PLATFORM_ARCHITECTURE §FTA6, MIGRATION_ROADMAP §M12.1). These are exact wire literals and MUST NOT be renamed or extended in v1: `active` = the account operates normally; `suspended` = a platform-global suspension (an admin action; §M12.3); `pending_deletion` = a `RequestAccountDeletion` has been accepted and the deletion tombstone is set (§M12.1 / §M40.1) — the owner-by-owner deletion workflow (§FTA35 / §M40) runs separately and is NOT part of W2-A; `terminated` = the deletion workflow has finalized / tombstoned the account (§FTA35). The concrete transition rules, cancellation semantics, and who may terminate directly are Account Lifecycle domain rules that W2-A does NOT lock (§M12.4).
 */
export type AccountStandingState = 'active' | 'suspended' | 'pending_deletion' | 'terminated';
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
 * The strict enriched-producer shape for `study.session.completed` v2. Structurally composed over the tolerant `EventEnvelope` base (the neutral IR flattens a single-level `allOf` over a flat object; it does not recurse into `EnrichedEventEnvelope`'s own `allOf`), then every strict new-producer guarantee is restated here directly — exactly the subset `EnrichedEventEnvelope` promotes to `required`: a strict `LineageId` `correlationId`, an explicit `causationId` key (nullable at a genuine root), and `aggregateType` + `aggregateId`. `aggregateVersion` stays optional (no ordered stream). The envelope MAJOR is pinned to this contract's x-contract.version (2).
 */
export type StudySessionCompletedV2Event = EventEnvelope & {
  type: StudySessionCompletedV2EventType;
  version: StudySessionCompletedV2EnvelopeVersion;
  payload: StudySessionCompletedV2Payload;
  /**
   * M9.3 new producer — REQUIRED, strict bounded LineageId (§O10). No legacy `traceId` fallback for a new producer.
   */
  correlationId: string;
  /**
   * M9.3 new producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  /**
   * M9.3 new producer — REQUIRED (§C9 aggregate_type). Always "study_session" for this event.
   */
  aggregateType: string;
  /**
   * M9.3 new producer — REQUIRED (§C9 aggregate_id). The `study_sessions` row id (a UUID string).
   */
  aggregateId: string;
};
/**
 * Discriminant literal for this event contract. The semantic event TYPE does not change across payload MAJOR versions (§C12.1) — it is exactly `study.session.completed`, identical to v1.
 */
export type StudySessionCompletedV2EventType = 'study.session.completed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (2); e.g. 2.0.0, 2.1.0, 2.999.7. 1.x is v1's domain; 3.x would be a future major.
 */
export type StudySessionCompletedV2EnvelopeVersion = string;
/**
 * EventEnvelope narrowed to the `account.registered` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit. `aggregateVersion` stays optional. The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type AccountRegisteredEvent = EventEnvelope & {
  type: AccountRegisteredEventType;
  version: AccountRegisteredEnvelopeVersion;
  payload: AccountRegisteredPayload;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). No legacy `traceId` fallback for a new producer.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  /**
   * New producer — REQUIRED (§C9 aggregate_type). Always "account" for this event; the aggregate is the account, identified by the Supabase Auth `sub`.
   */
  aggregateType: string;
  /**
   * New producer — REQUIRED (§C9 aggregate_id). The Supabase Auth `sub` (a UUID string).
   */
  aggregateId: string;
};
/**
 * Discriminant literal for this event contract (MIGRATION_ROADMAP §M12.2 exact wire name).
 */
export type AccountRegisteredEventType = 'account.registered';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type AccountRegisteredEnvelopeVersion = string;
/**
 * EventEnvelope narrowed to the `account.status.changed` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion`. Account standing is a genuinely ordered per-account stream (§C10 / §FTA41), so `aggregateVersion` is the authoritative ordering signal — a downstream security projection uses it for ordering, idempotency (already-applied version → no-op), and stale-event rejection (a lower `aggregateVersion` after a higher one is dropped). This is the §FTA41 'status version'; it reuses the canonical envelope `aggregateVersion` / `stream_sequence` primitive, not a new field. The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type AccountStatusChangedEvent = EventEnvelope & {
  type: AccountStatusChangedEventType;
  version: AccountStatusChangedEnvelopeVersion;
  payload: AccountStatusChangedPayload;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). No legacy `traceId` fallback for a new producer.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  /**
   * New producer — REQUIRED (§C9 aggregate_type). Always "account" for this event; the aggregate is the account, identified by the Supabase Auth `sub`.
   */
  aggregateType: string;
  /**
   * New producer — REQUIRED (§C9 aggregate_id). The Supabase Auth `sub` (a UUID string) whose standing changed.
   */
  aggregateId: string;
  /**
   * REQUIRED for account.status.changed (§C9 aggregate_version / §C10 stream_sequence — the same signal; §FTA41 'events idempotent by status version'). The monotonic per-account AccountStanding / account-status sequence, assigned by the producer in the same local transaction as the standing write. A downstream security projection MUST use it for ordering, idempotency (a re-delivered already-applied version is a no-op), and stale-event rejection (a lower value after a higher one is dropped). Inherits the canonical envelope `aggregateVersion` constraints (integer, minimum 0); the concrete numbering / storage is Stage 2+ business work and is NOT specified here.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract (PLATFORM_ARCHITECTURE §FTA6 / MIGRATION_ROADMAP §M12.1 exact wire name).
 */
export type AccountStatusChangedEventType = 'account.status.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type AccountStatusChangedEnvelopeVersion = string;
/**
 * The exact §FTA6 discriminator set for `account.status.changed` — the kinds of standing transition a security projection distinguishes. Exact wire literals; MUST NOT be renamed or extended in v1. `deletion_requested` here is the projection-facing discriminator for the transition into `pending_deletion`; the dedicated `account.deletion_requested` event (which also triggers the §M40 deletion workflow and is the migration deletion tombstone) is a separate contract.
 */
export type AccountStatusChange = 'suspended' | 'reactivated' | 'deletion_requested' | 'terminated';
/**
 * EventEnvelope narrowed to the `account.deletion_requested` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit. `aggregateVersion` stays optional. The envelope MAJOR is pinned to this contract's x-contract.version (1). This event carries no completion, purge, or identity-deletion field by design — it cannot masquerade as a finished deletion.
 */
export type AccountDeletionRequestedEvent = EventEnvelope & {
  type: AccountDeletionRequestedEventType;
  version: AccountDeletionRequestedEnvelopeVersion;
  payload: AccountDeletionRequestedPayload;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). No legacy `traceId` fallback for a new producer.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  /**
   * New producer — REQUIRED (§C9 aggregate_type). Always "account" for this event.
   */
  aggregateType: string;
  /**
   * New producer — REQUIRED (§C9 aggregate_id). The Supabase Auth `sub` (a UUID string) whose deletion was requested.
   */
  aggregateId: string;
};
/**
 * Discriminant literal for this event contract (MIGRATION_ROADMAP §M40.1 / PLATFORM_ARCHITECTURE §FTA35 exact wire name). It is `account.deletion_requested` — a REQUEST — never `account.deletion_completed` / `account.deleted` / `account.terminated`.
 */
export type AccountDeletionRequestedEventType = 'account.deletion_requested';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type AccountDeletionRequestedEnvelopeVersion = string;
/**
 * EventEnvelope narrowed to the `account.deletion_cancelled` fact, in the strict enriched new-producer shape (M9.2), PLUS a REQUIRED `aggregateVersion`: the account status version the cancellation transition wrote (the same per-account sequence `account.status.changed` carries), so a consumer can order a cancellation against the request (whose `account.deletion_requested` from this producer carries the `aggregateVersion` its request transition wrote, V014) and drop a stale replay. It SHARES its `aggregateVersion` (and its `correlationId`) with the paired `account.status.changed` of the same cancellation: both announce the one transition, so a consumer that dedupes or orders by `aggregateVersion` alone must also key on `type`. The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type AccountDeletionCancelledEvent = EventEnvelope & {
  type: AccountDeletionCancelledEventType;
  version: AccountDeletionCancelledEnvelopeVersion;
  payload: AccountDeletionCancelledPayload;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). Shared with the `account.status.changed` row of the same cancellation.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  /**
   * New producer — REQUIRED (§C9 aggregate_type). Always "account" for this event.
   */
  aggregateType: string;
  /**
   * New producer — REQUIRED (§C9 aggregate_id). The Supabase Auth `sub` (a UUID string) whose deletion request was cancelled.
   */
  aggregateId: string;
  /**
   * REQUIRED. The account status version written by the cancellation transition (§C9 aggregate_version / §C10 stream_sequence; the same per-account sequence as `account.status.changed`). Equal to the `aggregateVersion` of the paired `account.status.changed` with the same `correlationId`.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract. It is a CANCELLATION of a pending request — never `account.reactivated` / `account.restored` of a terminated account.
 */
export type AccountDeletionCancelledEventType = 'account.deletion_cancelled';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type AccountDeletionCancelledEnvelopeVersion = string;
/**
 * The canonical account-standing state machine values (PLATFORM_ARCHITECTURE §FTA6, MIGRATION_ROADMAP §M12.1). These are exact wire literals and MUST NOT be renamed or extended in v1: `active` = the account operates normally; `suspended` = a platform-global suspension (an admin action; §M12.3); `pending_deletion` = a `RequestAccountDeletion` has been accepted and the deletion tombstone is set (§M12.1 / §M40.1) — the owner-by-owner deletion workflow (§FTA35 / §M40) runs separately and is NOT part of W2-A; `terminated` = the deletion workflow has finalized / tombstoned the account (§FTA35). The concrete transition rules, cancellation semantics, and who may terminate directly are Account Lifecycle domain rules that W2-A does NOT lock (§M12.4).
 */
export type AccountStandingState1 = 'active' | 'suspended' | 'pending_deletion' | 'terminated';
/**
 * EventEnvelope narrowed to the `account.restrictions.changed` fact, in the strict enriched new-producer shape (M9.2), PLUS a REQUIRED `aggregateVersion`: the per-account status version the change wrote (the same monotonic sequence `account.status.changed` carries — one clock per account). A projection uses it for ordering, idempotency (an already-applied version is a no-op) and stale-event rejection. The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type AccountRestrictionsChangedEvent = EventEnvelope & {
  type: AccountRestrictionsChangedEventType;
  version: AccountRestrictionsChangedEnvelopeVersion;
  payload: AccountRestrictionsChangedPayload;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10).
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  /**
   * New producer — REQUIRED (§C9 aggregate_type). Always "account" for this event.
   */
  aggregateType: string;
  /**
   * New producer — REQUIRED (§C9 aggregate_id). The Supabase Auth `sub` (a UUID string) whose restrictions changed.
   */
  aggregateId: string;
  /**
   * REQUIRED. The per-account status version written by this change (§C9 aggregate_version / §C10 stream_sequence; the same sequence as `account.status.changed`).
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract.
 */
export type AccountRestrictionsChangedEventType = 'account.restrictions.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type AccountRestrictionsChangedEnvelopeVersion = string;
/**
 * The exact platform-global account-security restriction vocabulary (owner decision W2-OWN-2). Exact wire literals; MUST NOT be renamed or extended in v1. `global_lock` = every authenticated action of the account is refused; `step_up_required` = sensitive actions require a recent re-authentication.
 */
export type AccountRestriction = 'global_lock' | 'step_up_required';
/**
 * Which change this event records for `restriction`: `set` (the restriction now applies) or `cleared` (it no longer applies).
 */
export type AccountRestrictionChange = 'set' | 'cleared';
/**
 * unuttum = forgot, kismen = partial, hatirladim = recalled.
 */
export type SrReviewResult = 'unuttum' | 'kismen' | 'hatirladim';
/**
 * Item status after applying the review (a review never freezes an item).
 */
export type SrStatusAfterReview = 'aktif' | 'kalici';
/**
 * Provenance discriminant (§M13.4 `preparation.origin = MIGRATION_BASELINE`). `migration_baseline` marks the exactly-one migrated Preparation created for an existing learner at cutover (never fabricated history for a learner who never existed); `user_created` marks any Preparation a user creates themselves after migration.
 */
export type PreparationOrigin = 'migration_baseline' | 'user_created';
/**
 * Deliberately carries NO field. The subject of the query is the authenticated caller — the verified end-user principal (`sub`), established by the runtime's authentication, never by a client-supplied value. There is no user identifier, owner identifier, token or selector here, so there is no impersonation surface and nothing a caller could spoof. The object is deliberately CLOSED (`additionalProperties: false`): it is an EXACT-EMPTY request, so ANY property — not merely a banned name — makes it invalid. This is an explicit, narrow exception to the repository's open-schema (tolerant-reader) default, justified by the security invariant that a selected-Preparation request carries no client-controlled selector; a future field here is a deliberate contract change, never an additive one.
 */
export type GetSelectedPreparationRequest = Record<string, never>;
/**
 * The typed failure of this query, carried as the stable `code` of the repository's canonical error taxonomy (Spring PlatformException / ApiError; Node ServiceError detail code) under the `NOT_FOUND` category. `NO_SELECTED_PREPARATION`: the caller has no resolvable selected Preparation (no pointer, or a pointer that does not target a Preparation the caller owns). Never an empty success, never a deterministic-baseline / first / newest Preparation fallback.
 */
export type GetSelectedPreparationFailureCode = 'NO_SELECTED_PREPARATION';
/**
 * The provenance discriminant, constrained to exactly `migration_baseline` (the `migration_baseline` value of preparation.v1 PreparationOrigin). A `user_created` Preparation is unrepresentable in this response: this query can never return one.
 */
export type MigratedBaselinePreparationOrigin = 'migration_baseline';
/**
 * The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Spring PlatformException / ApiError; Node ServiceError detail code). `NO_MIGRATED_BASELINE_PREPARATION` (NOT_FOUND): the authoritative migration state proves there is no migrated baseline for this user — never a fallback to the selected, oldest, newest or any other Preparation, never a deterministic-id calculation. `MIGRATION_BASELINE_INTEGRITY_VIOLATION` (CONFLICT): the persisted Preparation / migration records contradict the §M13.4 invariants (a missing or disagreeing compatibility record, a non-baseline target, more than one baseline, or provenance that does not match the accepted baseline definition) — fail closed: the caller MUST NOT retry as if transient and MUST NOT pick a candidate. A malformed `userId` and authentication/authorization failures are NOT contract failure codes: they use the shared VALIDATION and auth taxonomy.
 */
export type GetMigratedBaselinePreparationFailureCode =
  'NO_MIGRATED_BASELINE_PREPARATION' | 'MIGRATION_BASELINE_INTEGRITY_VIOLATION';
/**
 * The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Spring PlatformException / ApiError; Node ServiceError detail code). `MATERIALIZATION_NOT_ELIGIBLE` (CONFLICT): the authoritative standing is one the owner policy does not allow to be materialized (today: pending_deletion and terminated — the deletion tombstone is set); it does NOT reveal which. The caller MUST NOT materialize, backfill or resurrect, and MUST NOT retry as if transient. `MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED` (NOT_FOUND): the owner holds NO authoritative standing for this learner (never initialized, or unknown) — fail closed; it does NOT assert that the learner does not exist or is not deleted, and the owner never creates or infers one. The caller MUST NOT materialize; it may re-ask later, after Account Lifecycle has established a standing. A malformed `userId` and authentication / authorization failures are NOT contract failure codes: they use the shared VALIDATION and auth taxonomy.
 */
export type GetMaterializationEligibilityFailureCode =
  'MATERIALIZATION_NOT_ELIGIBLE' | 'MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED';
/**
 * EventEnvelope narrowed to the `examCatalog.examVersionPublished` fact, in the strict enriched new-producer shape (M9.2).
 */
export type ExamVersionPublishedEvent = EventEnvelope & {
  type: ExamVersionPublishedEventType;
  version: ExamVersionPublishedEnvelopeVersion;
  payload: ExamVersionPublishedPayload;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10).
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  /**
   * New producer — REQUIRED (§C9 aggregate_type). Always "examVersion" for this event.
   */
  aggregateType: 'examVersion';
  /**
   * New producer — REQUIRED (§C9 aggregate_id). The published ExamVersion's `id`.
   */
  aggregateId: string;
};
/**
 * Discriminant literal for this event contract.
 */
export type ExamVersionPublishedEventType = 'examCatalog.examVersionPublished';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1).
 */
export type ExamVersionPublishedEnvelopeVersion = string;
/**
 * EventEnvelope narrowed to the `curriculum.curriculumVersionPublished` fact, in the strict enriched new-producer shape (M9.2).
 */
export type CurriculumVersionPublishedEvent = EventEnvelope & {
  type: CurriculumVersionPublishedEventType;
  version: CurriculumVersionPublishedEnvelopeVersion;
  payload: CurriculumVersionPublishedPayload;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10).
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  /**
   * New producer — REQUIRED (§C9 aggregate_type). Always "curriculumVersion" for this event.
   */
  aggregateType: 'curriculumVersion';
  /**
   * New producer — REQUIRED (§C9 aggregate_id). The published CurriculumVersion's `id`.
   */
  aggregateId: string;
};
/**
 * Discriminant literal for this event contract.
 */
export type CurriculumVersionPublishedEventType = 'curriculum.curriculumVersionPublished';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1).
 */
export type CurriculumVersionPublishedEnvelopeVersion = string;
/**
 * EventEnvelope narrowed to the `preparation.preparationCreated` fact, in the strict enriched new-producer shape (M9.2).
 */
export type PreparationCreatedEvent = EventEnvelope & {
  type: PreparationCreatedEventType;
  version: PreparationCreatedEnvelopeVersion;
  payload: PreparationCreatedPayload;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10).
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  /**
   * New producer — REQUIRED (§C9 aggregate_type). Always "preparation" for this event.
   */
  aggregateType: 'preparation';
  /**
   * New producer — REQUIRED (§C9 aggregate_id). The created Preparation's `id`.
   */
  aggregateId: string;
};
/**
 * Discriminant literal for this event contract.
 */
export type PreparationCreatedEventType = 'preparation.preparationCreated';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1).
 */
export type PreparationCreatedEnvelopeVersion = string;
/**
 * The strict enriched-producer shape for `study.session.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type StudySessionChangedEvent = EventEnvelope & {
  type: StudySessionChangedEventType;
  version: StudySessionChangedEnvelopeVersion;
  payload: StudySessionChangedPayload;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). All events of one import operation share one correlationId.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: StudySessionChangedAggregateType;
  /**
   * New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The owning learner's user id (a UUID) — the stream key. It always equals `payload.userId`; the study session itself is identified by `payload.studySessionId`.
   */
  aggregateId: string;
  /**
   * REQUIRED (§C9 aggregate_version / §C10 stream_sequence — the same signal). The learner study-session stream sequence assigned by the producer in the same local transaction as the mutation: the first committed mutation of a learner is 1, every further committed mutation is exactly the previous value + 1, and a rolled-back mutation consumes nothing. A consumer MUST use it for ordering, idempotency (a value <= last applied is a duplicate) and gap detection (a value > last applied + 1 is a GAP — see the event description; this event is NOT safe to apply across a gap).
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract — the semantic fact 'the authoritative state of a study session changed'. Distinct from `study.session.completed` (the occurrence fact).
 */
export type StudySessionChangedEventType = 'study.session.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type StudySessionChangedEnvelopeVersion = string;
/**
 * Canonical `@kpss/curriculum` subject key (`study_sessions.subject_id`). NOT a UUID.
 */
export type StudySessionChangedCurriculumKey = string;
/**
 * Canonical `@kpss/curriculum` topic key (`study_sessions.topic_id`). REQUIRED, never null. NOT a UUID.
 */
export type StudySessionChangedCurriculumKey1 = string;
/**
 * Discriminant literal for the ordered aggregate: the learner's set of study sessions. Not the per-session aggregate `study_session` that `study.session.completed` uses.
 */
export type StudySessionChangedAggregateType = 'learner_study_sessions';
/**
 * Canonical `@kpss/curriculum` subject key.
 */
export type StudySessionChangedCurriculumKey2 = string;
/**
 * Canonical `@kpss/curriculum` topic key.
 */
export type StudySessionChangedCurriculumKey3 = string;
/**
 * The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
 */
export type GetStudySessionSnapshotFailureCode = 'SNAPSHOT_STALE' | 'INVALID_CURSOR';
/**
 * The strict enriched-producer shape for `planner.day.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner planner stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type PlannerDayChangedEvent = EventEnvelope & {
  type: PlannerDayChangedEventType;
  version: PlannerDayChangedEnvelopeVersion;
  payload: PlannerDayState;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). All events of one planner write (one per changed program day) share one correlationId.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: PlannerDayChangedAggregateType;
  /**
   * New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The owning learner's user id (a UUID) — the stream key. It always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the producer materializer and the relay fence assert it); the program day itself is identified by `payload.programDayId`.
   */
  aggregateId: string;
  /**
   * REQUIRED (§C9 aggregate_version / §C10 stream_sequence — the same signal). The learner planner stream sequence assigned by the producer in the same local transaction as the write: the first committed changed day of a learner is 1, every further committed changed day is exactly the previous value + 1 (a write changing n days allocates n consecutive values, ascending by date), and a rolled-back write consumes nothing. A consumer MUST use it for ordering, idempotency (a value <= last applied is a duplicate) and gap detection (a value > last applied + 1 is a GAP — see the event description; this event is NOT safe to apply across a gap).
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract — the semantic fact 'the authoritative state of one program day of a learner changed'.
 */
export type PlannerDayChangedEventType = 'planner.day.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type PlannerDayChangedEnvelopeVersion = string;
/**
 * The program phase (`program_days.phase`).
 */
export type PlannerPhase = 'temel' | 'gelisim' | 'deneme' | 'taper' | 'sinav';
/**
 * The task type (`tasks.type`).
 */
export type PlannerTaskType =
  'konu_calisma' | 'soru_cozumu' | 'tekrar' | 'deneme' | 'deneme_analizi' | 'yanlis_analizi';
/**
 * The task status (`tasks.status`).
 */
export type PlannerTaskStatus = 'bekliyor' | 'tamamlandi' | 'devredildi' | 'iptal';
/**
 * Discriminant literal for the ordered aggregate: the learner's set of planner program days.
 */
export type PlannerDayChangedAggregateType = 'learner_planner_days';
/**
 * The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's planner stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
 */
export type GetPlannerDaySnapshotFailureCode = 'SNAPSHOT_STALE' | 'INVALID_CURSOR';
/**
 * The strict enriched-producer shape for `assessment.exam.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner exams stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type AssessmentExamChangedEvent = EventEnvelope & {
  type: AssessmentExamChangedEventType;
  version: AssessmentExamChangedEnvelopeVersion;
  payload: AssessmentExamState;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). All events of one exams write (one per changed exam) share one correlationId.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: AssessmentExamChangedAggregateType;
  /**
   * New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The owning learner's user id (a UUID) — the stream key. It always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the producer materializer and the relay fence assert it); the exam itself is identified by `payload.examId`.
   */
  aggregateId: string;
  /**
   * REQUIRED (§C9 aggregate_version / §C10 stream_sequence — the same signal). The learner exams stream sequence assigned by the producer in the same local transaction as the write: the first committed changed exam of a learner is 1, every further committed changed exam is exactly the previous value + 1 (a write changing n exams allocates n consecutive values), and a rolled-back write consumes nothing. A consumer MUST use it for ordering, idempotency (a value <= last applied is a duplicate) and gap detection (a value > last applied + 1 is a GAP — see the event description; this event is NOT safe to apply across a gap).
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract — the semantic fact 'the authoritative state of one practice exam of a learner changed (or the exam was deleted)'.
 */
export type AssessmentExamChangedEventType = 'assessment.exam.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type AssessmentExamChangedEnvelopeVersion = string;
/**
 * The `assessment.exam.changed` payload: EXACTLY ONE of a LIVE exam state (`deleted: false`, every field present — `AssessmentExamLiveState`) or a TOMBSTONE (`deleted: true`, only `userId`, `examId` and `deleted` — `AssessmentExamTombstone`). The `properties` below are the union of both shapes (so every language target renders one flat record whose live-only fields are optional); the `oneOf` is the authoritative rule: a live state missing a field, a tombstone carrying any live field, `deleted` of any other type and any undeclared key are all rejected.
 */
export type AssessmentExamState = AssessmentExamState1 & AssessmentExamState2;
export type AssessmentExamState1 = AssessmentExamLiveState | AssessmentExamTombstone;
/**
 * The practice exam type (`exams.type`) — exactly the Exams domain `ExamTypeDto` set. Live states only.
 */
export type AssessmentExamType = 'genel_deneme' | 'gy_brans' | 'gk_brans' | 'konu_denemesi';
/**
 * Discriminant literal for the ordered aggregate: the learner's set of practice exams.
 */
export type AssessmentExamChangedAggregateType = 'learner_exams';
/**
 * The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's exams stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
 */
export type GetAssessmentExamSnapshotFailureCode = 'SNAPSHOT_STALE' | 'INVALID_CURSOR';
/**
 * The strict enriched-producer shape for `review.item.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner review-item stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type ReviewItemChangedEvent = EventEnvelope & {
  type: ReviewItemChangedEventType;
  version: ReviewItemChangedEnvelopeVersion;
  payload: ReviewItemState;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). All events of one Progress write (one per changed review item) share one correlationId.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: ReviewItemChangedAggregateType;
  /**
   * New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The owning learner's user id (a UUID) — the stream key. It always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the producer materializer and the relay fence assert it); the review item itself is identified by `payload.reviewItemId`.
   */
  aggregateId: string;
  /**
   * REQUIRED (§C9 aggregate_version / §C10 stream_sequence — the same signal). The learner review-item stream sequence assigned by the producer in the same local transaction as the write: the first committed changed review item of a learner is 1, every further committed changed item is exactly the previous value + 1 (a write changing n items allocates n consecutive values), and a rolled-back write consumes nothing. A consumer MUST use it for ordering, idempotency (a value <= last applied is a duplicate) and gap detection (a value > last applied + 1 is a GAP — see the event description; this event is NOT safe to apply across a gap).
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract — the semantic fact 'the authoritative state of one spaced-repetition review item of a learner changed (or the item disappeared)'.
 */
export type ReviewItemChangedEventType = 'review.item.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type ReviewItemChangedEnvelopeVersion = string;
/**
 * The `review.item.changed` payload: EXACTLY ONE of a LIVE review-item state (`deleted: false`, every field present — `ReviewItemLiveState`) or a TOMBSTONE (`deleted: true`, only `userId`, `reviewItemId` and `deleted` — `ReviewItemTombstone`). The `properties` below are the union of both shapes (so every language target renders one flat record whose live-only fields are optional); the `oneOf` is the authoritative rule: a live state missing a field, a tombstone carrying any live field, `deleted` of any other type and any undeclared key are all rejected.
 */
export type ReviewItemState = ReviewItemState1 & ReviewItemState2;
export type ReviewItemState1 = ReviewItemLiveState | ReviewItemTombstone;
/**
 * Discriminant literal for the ordered aggregate: the learner's set of spaced-repetition review items.
 */
export type ReviewItemChangedAggregateType = 'learner_review_items';
/**
 * The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's review-item stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
 */
export type GetReviewItemSnapshotFailureCode = 'SNAPSHOT_STALE' | 'INVALID_CURSOR';
/**
 * The strict enriched-producer shape for `insight.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner insight stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type InsightChangedEvent = EventEnvelope & {
  type: InsightChangedEventType;
  version: InsightChangedEnvelopeVersion;
  payload: InsightState;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). All events of one Analytics write (one per changed or removed insight) share one correlationId.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: InsightChangedAggregateType;
  /**
   * New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The owning learner's user id (a UUID) — the stream key. It always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the producer materializer and the relay fence assert it); the insight itself is identified by `payload.insightId`.
   */
  aggregateId: string;
  /**
   * REQUIRED (§C9 aggregate_version / §C10 stream_sequence — the same signal). The learner insight stream sequence assigned by the producer in the same local transaction as the write: the first committed changed insight of a learner is 1, every further committed changed insight is exactly the previous value + 1 (a write changing n insights allocates n consecutive values), and a rolled-back write consumes nothing. A consumer MUST use it for ordering, idempotency (a value <= last applied is a duplicate) and gap detection (a value > last applied + 1 is a GAP — see the event description; this event is NOT safe to apply across a gap).
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract — the semantic fact 'the authoritative state of one insight of a learner changed (or the insight was removed)'.
 */
export type InsightChangedEventType = 'insight.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type InsightChangedEnvelopeVersion = string;
/**
 * The `insight.changed` payload: EXACTLY ONE of a LIVE insight state (`deleted: false`, every field present — `InsightLiveState`) or a TOMBSTONE (`deleted: true`, only `userId`, `insightId` and `deleted` — `InsightTombstone`). The `properties` below are the union of both shapes (so every language target renders one flat record whose live-only fields are optional); the `oneOf` is the authoritative rule: a live state missing a field, a tombstone carrying any live field, `deleted` of any other type and any undeclared key are all rejected.
 */
export type InsightState = InsightState1 & InsightState2;
export type InsightState1 = InsightLiveState | InsightTombstone;
/**
 * The insight type (`insights.type`).
 */
export type InsightType =
  | 'zayif_konu'
  | 'dusus_trendi'
  | 'yukselis_trendi'
  | 'tekrar_birikimi'
  | 'davranissal'
  | 'sure_yonetimi'
  | 'agirlik_sapmasi'
  | 'devir_tikanmasi';
/**
 * The insight severity (`insights.severity`).
 */
export type InsightSeverity = 'bilgi' | 'uyari' | 'kritik';
/**
 * The insight status (`insights.status`).
 */
export type InsightStatus = 'aktif' | 'okundu' | 'cozuldu' | 'arsiv';
/**
 * Live only. The insight type (`insights.type`).
 */
export type InsightType1 =
  | 'zayif_konu'
  | 'dusus_trendi'
  | 'yukselis_trendi'
  | 'tekrar_birikimi'
  | 'davranissal'
  | 'sure_yonetimi'
  | 'agirlik_sapmasi'
  | 'devir_tikanmasi';
/**
 * Live only. The insight severity (`insights.severity`).
 */
export type InsightSeverity1 = 'bilgi' | 'uyari' | 'kritik';
/**
 * Live only. The insight status (`insights.status`).
 */
export type InsightStatus1 = 'aktif' | 'okundu' | 'cozuldu' | 'arsiv';
/**
 * Discriminant literal for the ordered aggregate: the learner's set of insights.
 */
export type InsightChangedAggregateType = 'learner_insights';
/**
 * The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's insight stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
 */
export type GetInsightSnapshotFailureCode = 'SNAPSHOT_STALE' | 'INVALID_CURSOR';
/**
 * The source.
 */
export type LearnerHomeSourceName =
  'progress.study_sessions' | 'planner.days' | 'assessment.exams' | 'progress.review_items' | 'analytics.insights';
/**
 * The learner's stream state of this source.
 */
export type LearnerHomeStreamState = 'WARMING' | 'LIVE' | 'GAP' | 'QUARANTINED';
/**
 * Today's tasks.
 */
export type LearnerHomeTodayTasksTile = (LearnerHomeReadyTile | LearnerHomeWarmingTile) & {
  status: LearnerHomeTileStatus;
  /**
   * Today's tasks in program order.
   *
   * @maxItems 100
   */
  value?: LearnerHomeTask[];
};
/**
 * ready | warming.
 */
export type LearnerHomeTileStatus = 'ready' | 'warming';
/**
 * The task type.
 */
export type PlannerTaskType1 =
  'konu_calisma' | 'soru_cozumu' | 'tekrar' | 'deneme' | 'deneme_analizi' | 'yanlis_analizi';
/**
 * The task status.
 */
export type PlannerTaskStatus1 = 'bekliyor' | 'tamamlandi' | 'devredildi' | 'iptal';
/**
 * The program-not-started notice.
 */
export type LearnerHomeProgramStartTile = (LearnerHomeReadyTile | LearnerHomeWarmingTile) & {
  status: LearnerHomeTileStatus1;
  /**
   * The program start, or `null`.
   */
  value?: LearnerHomeProgramStart | null;
};
/**
 * ready | warming.
 */
export type LearnerHomeTileStatus1 = 'ready' | 'warming';
/**
 * The week summary.
 */
export type LearnerHomeWeekSummaryTile = (LearnerHomeReadyTile | LearnerHomeWarmingTile) & {
  status: LearnerHomeTileStatus2;
  /**
   * The week summary, or `null`.
   */
  value?: LearnerHomeWeekSummary | null;
};
/**
 * ready | warming.
 */
export type LearnerHomeTileStatus2 = 'ready' | 'warming';
/**
 * The forgetting-risk items.
 */
export type LearnerHomeAtRiskTopicsTile = (LearnerHomeReadyTile | LearnerHomeWarmingTile) & {
  status: LearnerHomeTileStatus3;
  /**
   * At most 3 due items.
   *
   * @maxItems 3
   */
  value?:
    | []
    | [LearnerHomeAtRiskTopic]
    | [LearnerHomeAtRiskTopic, LearnerHomeAtRiskTopic]
    | [LearnerHomeAtRiskTopic, LearnerHomeAtRiskTopic, LearnerHomeAtRiskTopic];
};
/**
 * ready | warming.
 */
export type LearnerHomeTileStatus3 = 'ready' | 'warming';
/**
 * The due review count.
 */
export type LearnerHomeReviewQueueCountTile = (LearnerHomeReadyTile | LearnerHomeWarmingTile) & {
  status: LearnerHomeTileStatus4;
  /**
   * Due items (`aktif`, `nextReviewDate <= today`).
   */
  value?: number;
};
/**
 * ready | warming.
 */
export type LearnerHomeTileStatus4 = 'ready' | 'warming';
/**
 * The exam trend.
 */
export type LearnerHomeExamTrendTile = (LearnerHomeReadyTile | LearnerHomeWarmingTile) & {
  status: LearnerHomeTileStatus5;
  /**
   * The exam trend, or `null`.
   */
  value?: LearnerHomeExamTrend | null;
};
/**
 * ready | warming.
 */
export type LearnerHomeTileStatus5 = 'ready' | 'warming';
/**
 * The insight strip.
 */
export type LearnerHomeActiveInsightTile = (LearnerHomeReadyTile | LearnerHomeWarmingTile) & {
  status: LearnerHomeTileStatus6;
  /**
   * The active insight, or `null`.
   */
  value?: LearnerHomeActiveInsight | null;
};
/**
 * ready | warming.
 */
export type LearnerHomeTileStatus6 = 'ready' | 'warming';
/**
 * The insight severity.
 */
export type InsightSeverity2 = 'bilgi' | 'uyari' | 'kritik';
/**
 * Today's discipline score.
 */
export type LearnerHomeDisciplineScoreTile = (LearnerHomeReadyTile | LearnerHomeWarmingTile) & {
  status: LearnerHomeTileStatus7;
  /**
   * The score, or `null`.
   */
  value?: number | null;
};
/**
 * ready | warming.
 */
export type LearnerHomeTileStatus7 = 'ready' | 'warming';
/**
 * The streak.
 */
export type LearnerHomeStreakTile = (LearnerHomeReadyTile | LearnerHomeWarmingTile) & {
  status: LearnerHomeTileStatus8;
  /**
   * The streak in days.
   */
  value?: number;
};
/**
 * ready | warming.
 */
export type LearnerHomeTileStatus8 = 'ready' | 'warming';
/**
 * The responding legacy owner: `progress` (progress-api: USER_TOPIC_PROGRESS, STUDY_SESSIONS, WRONG_ANSWERS, SR_ITEMS, SR_REVIEWS), `planner` (planner-api: PROGRAM_DAYS, TASKS), `assessment` (exams-api: EXAMS, EXAM_SUBJECT_RESULTS, EXAM_TOPIC_RESULTS).
 */
export type LegacyLearnerStateOwner = 'progress' | 'planner' | 'assessment';
/**
 * The legacy datasets whose rows PROVE a learner has KPSS learner-state — exactly the Spring `LegacyLearnerStateDataset` enum (platform-preparation), in its order. Deliberately NOT here: auth.users / profiles (an account, not a learner), settings / preferences, derived insights / daily metrics and content tables.
 */
export type LegacyLearnerStateDataset =
  | 'USER_TOPIC_PROGRESS'
  | 'STUDY_SESSIONS'
  | 'WRONG_ANSWERS'
  | 'SR_ITEMS'
  | 'SR_REVIEWS'
  | 'PROGRAM_DAYS'
  | 'TASKS'
  | 'EXAMS'
  | 'EXAM_SUBJECT_RESULTS'
  | 'EXAM_TOPIC_RESULTS';
/**
 * KE content lifecycle status (Core `KE_STATUS_VALUES`, Content Spec §17.1), in order.
 */
export type KeStatus = 'draft' | 'review' | 'approved' | 'published' | 'deprecated' | 'archived';
/**
 * The five fixed KE subjects (Core `KE_SUBJECT_VALUES`, Content Spec §7.3 / §10.2), in order.
 */
export type KeSubject = 'matematik' | 'tarih' | 'cografya' | 'vatandaslik' | 'turkce';
/**
 * Fact Node volatility tier (Core `VOLATILITY_TIER_VALUES`, Content Spec §19.5).
 */
export type KeVolatilityTier = 'stable' | 'slow' | 'fast';
/**
 * Version-pinning resolution mode (Core `RESOLUTION_MODE_VALUES`, Content Spec §9.4).
 */
export type KeResolutionMode = 'pinned' | 'tracking';
/**
 * Block plane (Core `BLOCK_PLANE_VALUES`, Block Types §5.10).
 */
export type KeBlockPlane = 'knowledge' | 'meta_content';
/**
 * Review outcome (Core `REVIEW_OUTCOME_VALUES`, Review §17).
 */
export type KeReviewOutcome = 'approve' | 'rework' | 'reject';
/**
 * Validation verdict (Core `VALIDATION_RESULT_KIND_VALUES`, Validation §6).
 */
export type KeValidationResultKind = 'pass' | 'warn' | 'fail' | 'not_evaluated';
/**
 * Concept lifecycle operation recorded in `concept_lifecycle_event.op` (Core `CONCEPT_LIFECYCLE_OP_VALUES`, Content Spec §7.5).
 */
export type KeConceptLifecycleOp = 'rename' | 'alias' | 'merge' | 'split' | 'deprecate' | 'redirect';
/**
 * Governance RFC stage (Core `RFC_STAGE_VALUES`, Governance §11), in order.
 */
export type KeRfcStage = 'draft' | 'review' | 'consistency_check' | 'decision' | 'adr' | 'apply_fan_out' | 'release';
/**
 * KE governance role (Core `ROLE_VALUES`, Governance §4), in order. In Wave 5 Core resolves it from the single nullable KE-role column of the Core `profiles` table; the Spring mirror is the multi-row `knowledge_engine_role_grant`.
 */
export type KeRole =
  | 'author'
  | 'ai_agent'
  | 'reviewer'
  | 'unit_owner'
  | 'domain_owner'
  | 'knowledge_architect'
  | 'document_owner'
  | 'release_manager'
  | 'auditor'
  | 'governance_board';
/**
 * The four publishable KE artifact kinds — exactly the kinds that receive an immutable ContentVersion (WAVE5_KE_QB_PLAN §2.2 `artifact_kind`).
 */
export type KeArtifactKind = 'concept' | 'fact_node' | 'block' | 'page';
/**
 * How a ContentVersion came to exist: `MIGRATION_BASELINE` = minted by the Spring backfill for an artifact `published` at the snapshot watermark (publish_sequence 1); `LEGACY_SHADOW` = minted by the shadow consumer for a Core publish fact (publish_sequence = last + 1).
 */
export type KeContentVersionOrigin = 'MIGRATION_BASELINE' | 'LEGACY_SHADOW';
/**
 * Where `published_at` comes from: `LEGACY_FACT` = the commit time of the Core legacy mutation fact; `MIGRATION_TIME` = the migration run time (Core stores no publish time — nothing is fabricated, §M15.2).
 */
export type KePublishedAtSource = 'LEGACY_FACT' | 'MIGRATION_TIME';
/**
 * CLOSED: the 28 Core KE write paths (brief §1 C6), one legacy mutation fact per committed op. There is no `submitForReview` op (it is `lifecycle.transition` draft→review), block publish rides on `lifecycle.transition` approved→published, `openSourceDefectEscalation` writes nothing and the AI pipeline writes nothing, so neither has an op. A new Core write path is a new contract version, never an unlisted string.
 */
export type KeAuthoringOp =
  | 'concept.create'
  | 'concept.add_alias'
  | 'concept.rename'
  | 'concept.merge'
  | 'concept.split'
  | 'concept.deprecate'
  | 'concept.redirect'
  | 'fact_node.create'
  | 'fact_node.create_version'
  | 'fact_node.approve_version'
  | 'fact_node.promote_version'
  | 'block.create'
  | 'block.create_version'
  | 'block.promote_update_version'
  | 'lifecycle.transition'
  | 'page.compose'
  | 'page.append_block'
  | 'edge.propose'
  | 'review.submit_outcome'
  | 'review.assert_exit'
  | 'validation.run'
  | 'governance.propose_rfc'
  | 'governance.advance_rfc_stage'
  | 'governance.record_adr'
  | 'governance.grant_exception'
  | 'governance.grant_override'
  | 'governance.transfer_ownership'
  | 'governance.record_audit_log';
/**
 * The 31 Core KE tables (schema `public`, src/db/schema/knowledge-engine/*.ts) plus `profile_role_assignment` — the role mirror: one row `{user_id, role}` per Core profile whose KE-role column is non-null. The enum ORDER is the snapshot page order: every table appears after every table it references by foreign key (the self-reference `block.supports_ref` is resolved by the importer, not by row order). The key columns that identify a row of each table are pinned in packages/contracts/src/knowledge-engine-contracts.ts (`KE_AUTHORING_TABLE_KEY_COLUMNS`) and in the snapshot golden.
 */
export type KeAuthoringTable =
  | 'concept'
  | 'concept_alias'
  | 'concept_redirect'
  | 'concept_lifecycle_event'
  | 'learning_objective'
  | 'fact_node'
  | 'fact_node_version'
  | 'block'
  | 'block_version'
  | 'block_learning_objective'
  | 'block_concept'
  | 'block_fact_ref'
  | 'page'
  | 'page_learning_objective'
  | 'page_block'
  | 'quiz_assessment'
  | 'edge'
  | 'derived_source'
  | 'glossary_entry'
  | 'review_record'
  | 'validation_rule'
  | 'validation_result'
  | 'rfc'
  | 'adr'
  | 'exception_record'
  | 'override_record'
  | 'audit_log'
  | 'governance_event'
  | 'stale_dependency_queue'
  | 'duplicate_check'
  | 'content_health_metric'
  | 'profile_role_assignment';
/**
 * The published body of ONE artifact: EXACTLY ONE of the four closed kind bodies, selected by `kind`. The `properties` below are the union of the four shapes (so every language target renders one flat record whose kind-specific fields are optional); the `oneOf` is the authoritative rule — a body missing a field of its kind, carrying a field of another kind, or carrying any undeclared key is rejected.
 */
export type KePublishedArtifactBody = KePublishedArtifactBody1 & KePublishedArtifactBody2;
export type KePublishedArtifactBody1 =
  KePublishedConceptBody | KePublishedFactNodeBody | KePublishedBlockBody | KePublishedPageBody;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid = string;
/**
 * The five fixed KE subjects (Core `KE_SUBJECT_VALUES`, Content Spec §7.3 / §10.2), in order.
 */
export type KeSubject1 = 'matematik' | 'tarih' | 'cografya' | 'vatandaslik' | 'turkce';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid1 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid2 = string;
/**
 * Fact Node volatility tier (Core `VOLATILITY_TIER_VALUES`, Content Spec §19.5).
 */
export type KeVolatilityTier1 = 'stable' | 'slow' | 'fast';
/**
 * The published version (`fact_node.latest_published_version` = `fact_node_version.version`).
 */
export type KeSemver = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid3 = string;
/**
 * Block plane (Core `BLOCK_PLANE_VALUES`, Block Types §5.10).
 */
export type KeBlockPlane1 = 'knowledge' | 'meta_content';
/**
 * The five fixed KE subjects (Core `KE_SUBJECT_VALUES`, Content Spec §7.3 / §10.2), in order.
 */
export type KeSubject2 = 'matematik' | 'tarih' | 'cografya' | 'vatandaslik' | 'turkce';
/**
 * The published version (`block.latest_published_version` = `block_version.version`).
 */
export type KeSemver1 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid4 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid5 = string;
/**
 * Version-pinning resolution mode (Core `RESOLUTION_MODE_VALUES`, Content Spec §9.4).
 */
export type KeResolutionMode1 = 'pinned' | 'tracking';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid6 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid7 = string;
/**
 * The pinned `page_block.block_version`.
 */
export type KeSemver2 = string;
/**
 * Version-pinning resolution mode (Core `RESOLUTION_MODE_VALUES`, Content Spec §9.4).
 */
export type KeResolutionMode2 = 'pinned' | 'tracking';
/**
 * The five fixed KE subjects (Core `KE_SUBJECT_VALUES`, Content Spec §7.3 / §10.2), in order.
 */
export type KeSubject3 = 'matematik' | 'tarih' | 'cografya' | 'vatandaslik' | 'turkce';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid8 = string;
/**
 * Fact Node volatility tier (Core `VOLATILITY_TIER_VALUES`, Content Spec §19.5).
 */
export type KeVolatilityTier2 = 'stable' | 'slow' | 'fast';
/**
 * fact_node and block.
 */
export type KeSemver3 = string;
/**
 * Block plane (Core `BLOCK_PLANE_VALUES`, Block Types §5.10).
 */
export type KeBlockPlane2 = 'knowledge' | 'meta_content';
/**
 * EventEnvelope narrowed to the KE legacy mutation fact, in the strict enriched new-producer shape (M9.2) plus a REQUIRED `aggregateVersion` (the global authoring stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1). `occurredAt` is the Core commit time of the op — the `published_at` of a `LEGACY_SHADOW` ContentVersion minted from this fact.
 */
export type KeLegacyMutationRecordedEvent = EventEnvelope & {
  type: KeLegacyMutationRecordedEventType;
  version: KeLegacyMutationRecordedEnvelopeVersion;
  producer: KeLegacyMutationProducer;
  payload: KeLegacyMutationPayload;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10): the request lineage of the Core action that ran the op.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: KeLegacyMutationAggregateType;
  aggregateId: KeLegacyMutationAggregateId;
  /**
   * REQUIRED. The global authoring stream sequence allocated in the op's transaction (`ke_authoring_stream.last_sequence + 1`): gapless across committed ops, a rolled-back op consumes nothing. The consumer's ordering, idempotency and gap-detection key.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract.
 */
export type KeLegacyMutationRecordedEventType = 'knowledge_engine.legacy.mutation_recorded';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type KeLegacyMutationRecordedEnvelopeVersion = string;
/**
 * The only producer: the Core monolith (it is the KE authority until the §M15.4 cutover).
 */
export type KeLegacyMutationProducer = 'kpss-core';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid9 = string;
/**
 * KE governance role (Core `ROLE_VALUES`, Governance §4), in order. In Wave 5 Core resolves it from the single nullable KE-role column of the Core `profiles` table; the Spring mirror is the multi-row `knowledge_engine_role_grant`.
 */
export type KeRole1 =
  | 'author'
  | 'ai_agent'
  | 'reviewer'
  | 'unit_owner'
  | 'domain_owner'
  | 'knowledge_architect'
  | 'document_owner'
  | 'release_manager'
  | 'auditor'
  | 'governance_board';
/**
 * The content_hash of the artifact's `KePublishedArtifactBody` after the commit — Spring compares it with the `content_hash` of the ContentVersion it mints.
 */
export type KeSha256Hex = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid10 = string;
/**
 * The one global authoring stream.
 */
export type KeLegacyMutationAggregateType = 'knowledge_engine_authoring';
/**
 * The one global authoring stream has the fixed id `global`.
 */
export type KeLegacyMutationAggregateId = 'global';
/**
 * Fail-closed outcomes. Producer side (the op rolls back): `ENVELOPE_OVERSIZE` (UTF-8 bytes of JSON.stringify(envelope) > 262144), `NON_CANONICAL_JSON` (the envelope is not RFC 8785-canonicalizable), `INVALID_ENVELOPE`, `INVALID_PAYLOAD`. Consumer side (halt, never skip): `SEQUENCE_GAP` (aggregateVersion > last applied + 1), `SEQUENCE_CONFLICT` (an already-applied aggregateVersion arrives with a different eventId).
 */
export type KeLegacyFactFailureCode =
  | 'ENVELOPE_OVERSIZE'
  | 'NON_CANONICAL_JSON'
  | 'INVALID_ENVELOPE'
  | 'INVALID_PAYLOAD'
  | 'SEQUENCE_GAP'
  | 'SEQUENCE_CONFLICT';
/**
 * EventEnvelope narrowed to the KE ContentVersion publication fact, in the strict enriched new-producer shape (M9.2) plus a REQUIRED `aggregateVersion`. The aggregate is ONE artifact: `aggregateId` = the artifact id and `aggregateVersion` = the ContentVersion's `publishSequence` (per artifact: 1, 2, 3, … without gaps). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type KeContentVersionPublishedEvent = EventEnvelope & {
  type: KeContentVersionPublishedEventType;
  version: KeContentVersionPublishedEnvelopeVersion;
  payload: KeContentVersionPublishedPayload;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10).
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root (a baseline run). For a `LEGACY_SHADOW` row it is the `eventId` of the legacy mutation fact that published the artifact. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: KeContentVersionPublishedAggregateType;
  aggregateId: KeLowerUuid12;
  /**
   * REQUIRED. Always equals `payload.publishSequence`.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract.
 */
export type KeContentVersionPublishedEventType = 'knowledge_engine.content_version.published';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type KeContentVersionPublishedEnvelopeVersion = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid11 = string;
/**
 * sha256 of the RFC 8785 canonical JSON of the ContentVersion's `KePublishedArtifactBody`.
 */
export type KeSha256Hex1 = string;
/**
 * The aggregate is one KE artifact (its ContentVersion stream).
 */
export type KeContentVersionPublishedAggregateType = 'knowledge_engine_artifact';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid12 = string;
/**
 * `SNAPSHOT_STALE` — the source can no longer serve watermark W consistently (the snapshot transaction ended or the export directory belongs to another W): restart from the first page. `INVALID_CURSOR` — the cursor is malformed, was issued for another watermark, or was sent without a watermark.
 */
export type KeAuthoringSnapshotFailureCode = 'SNAPSHOT_STALE' | 'INVALID_CURSOR';
/**
 * `USABLE` — the concept exists, its lifecycle status is `published` and it has no redirect. `NOT_USABLE` — the concept exists but is not `published` or is redirected (see `redirectToConceptId`). `UNKNOWN` — no such concept in the KE shadow.
 */
export type KeConceptUsabilityVerdict = 'USABLE' | 'NOT_USABLE' | 'UNKNOWN';
/**
 * KE content lifecycle status (Core `KE_STATUS_VALUES`, Content Spec §17.1), in order.
 */
export type KeStatus1 = 'draft' | 'review' | 'approved' | 'published' | 'deprecated' | 'archived';
/**
 * `SHADOW_NOT_READY` — the KE shadow has not completed its baseline backfill, so `UNKNOWN` would be misleading; the caller must not treat any id as unknown.
 */
export type KeConceptUsabilityFailureCode = 'SHADOW_NOT_READY';
/**
 * The question identity (caller-supplied, so a retried create can never mint a second question).
 */
export type QuestionBankLowerUuid = string;
/**
 * The question subject — exactly the V017 `chk_question_subject` list (the five fixed KE subjects), in order.
 */
export type QuestionBankSubject = 'matematik' | 'tarih' | 'cografya' | 'vatandaslik' | 'turkce';
/**
 * The unit owner (a plain user id, never a foreign key).
 */
export type QuestionBankLowerUuid1 = string;
/**
 * The domain owner (a plain user id, never a foreign key).
 */
export type QuestionBankLowerUuid2 = string;
/**
 * When the rationale may reach a learner — exactly the V017 `chk_question_version_release_policy` list. Only ALWAYS releases it with the question itself (decision T7); AFTER_ANSWER / NEVER keep it in the secret table.
 */
export type QuestionBankRationaleReleasePolicy = 'ALWAYS' | 'AFTER_ANSWER' | 'NEVER';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid3 = string;
/**
 * The question authoring status — exactly the V017 `chk_question_status` list: the KE content vocabulary plus `rejected` (the terminal outcome of a `reject` review). Transitions (W5-L): draft → review (submit); review → approved | draft | rejected (review approve / rework / reject); approved → published (publish); published → draft (revise: a new draft cycle — the published versions stay immutable and live).
 */
export type QuestionBankStatus = 'draft' | 'review' | 'approved' | 'published' | 'rejected' | 'deprecated' | 'archived';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid4 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid5 = string;
/**
 * The difficulty vocabulary — exactly the V017 `chk_question_version_difficulty` list, in order. A nullable difficulty field restates these values inline plus `null`.
 */
export type QuestionBankDifficulty = 'kolay' | 'orta' | 'zor';
/**
 * The closed typed failures of the five question-bank commands (every failure writes nothing). VALIDATION_FAILED — a malformed request or draft. QUESTION_NOT_FOUND — no such question. QUESTION_ALREADY_EXISTS — the create's `questionId` is taken. ROLE_NOT_GRANTED — the actor lacks the command's Question Bank role (author: create / revise / submit; reviewer: review; release_manager: publish) in the append-only role log. ILLEGAL_TRANSITION — the question's status does not allow the command. STALE_STATE — the request names a revision that is not the latest one, or a concurrent command moved the status first (compare-and-set lost). FOUR_EYES_VIOLATION — the reviewer authored the reviewed revision. REVIEW_APPROVAL_MISSING — publish found no `approve` review of the revision by someone other than its author (the W2-9 four-eyes-before-publish invariant). CONCEPT_NOT_USABLE — a concept id is not USABLE (or none was given for an AUTHORED question, T9). CONCEPT_USABILITY_UNAVAILABLE — the concept usability query is not ready (SHADOW_NOT_READY); nothing is treated as usable. EXAM_MAPPING_INVALID — an exam version is unknown or does not contain the mapped curriculum subject.
 */
export type QuestionBankCommandFailureCode =
  | 'VALIDATION_FAILED'
  | 'QUESTION_NOT_FOUND'
  | 'QUESTION_ALREADY_EXISTS'
  | 'ROLE_NOT_GRANTED'
  | 'ILLEGAL_TRANSITION'
  | 'STALE_STATE'
  | 'FOUR_EYES_VIOLATION'
  | 'REVIEW_APPROVAL_MISSING'
  | 'CONCEPT_NOT_USABLE'
  | 'CONCEPT_USABILITY_UNAVAILABLE'
  | 'EXAM_MAPPING_INVALID';
/**
 * The KE review vocabulary — exactly the V017 `chk_question_review_outcome` list: approve → approved, rework → draft, reject → rejected.
 */
export type QuestionBankReviewOutcome = 'approve' | 'rework' | 'reject';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid6 = string;
/**
 * The version's content hash (sha256 of the RFC 8785 canonical JSON of its QuestionBankPublishedQuestionBody).
 */
export type QuestionBankSha256Hex = string;
/**
 * EventEnvelope narrowed to the Question Bank publication fact, in the strict enriched new-producer shape (M9.2) plus a REQUIRED `aggregateVersion`. The aggregate is ONE question: `aggregateId` = the question id and `aggregateVersion` = the version's `publishSequence` (per question: 1, 2, 3, … without gaps — V017 enforces it). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type QuestionBankQuestionVersionPublishedEvent = EventEnvelope & {
  type: QuestionBankQuestionVersionPublishedEventType;
  version: QuestionBankQuestionVersionPublishedEnvelopeVersion;
  payload: QuestionBankQuestionVersionPublishedPayload;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10).
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` at a genuine root (an authoring publish command or a baseline run). NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: QuestionBankQuestionVersionPublishedAggregateType;
  aggregateId: QuestionBankLowerUuid8;
  /**
   * REQUIRED. Always equals `payload.publishSequence`.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract.
 */
export type QuestionBankQuestionVersionPublishedEventType = 'question_bank.question_version.published';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); e.g. 1.0.0, 1.7.3.
 */
export type QuestionBankQuestionVersionPublishedEnvelopeVersion = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid7 = string;
/**
 * Where a question / version comes from — exactly the V017 `chk_question_origin` list. MIGRATION_BASELINE is always publish sequence 1 and is the only origin that may carry no concept ids (decision T9).
 */
export type QuestionBankQuestionOrigin = 'AUTHORED' | 'MIGRATION_BASELINE';
/**
 * sha256 (lowercase hex) of the UTF-8 bytes of the RFC 8785 canonical JSON of the version's QuestionBankPublishedQuestionBody.
 */
export type QuestionBankSha256Hex1 = string;
/**
 * The aggregate is one question (its QuestionVersion stream).
 */
export type QuestionBankQuestionVersionPublishedAggregateType = 'question_bank_question';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid8 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid9 = string;
/**
 * The version content hash (sha256 of the RFC 8785 canonical JSON of its QuestionBankPublishedQuestionBody); an attempt pins exactly this content.
 */
export type QuestionBankSha256Hex2 = string;
/**
 * A SHA-256 digest as 64 lowercase hex characters (V017 `chk_question_version_content_hash`).
 */
export type QuestionBankSha256Hex3 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid13 = string;
/**
 * The published block version.
 */
export type KeSemver4 = string;
/**
 * The KE edge types a learner projection keeps — an allow-list of the ratified Core types (Content Spec §3.3). `misconception` is never kept (it encodes which option is a distractor); `contradicts` and `formulaOf` are not assessment learner edges.
 */
export type KeAssessmentLearnerEdgeType = 'requires' | 'relatedTo' | 'elaborates' | 'exampleOf';
/**
 * The delivery projection version of every Wave 6 KE delivery body (T9). A different projection is a new version string, never a silent change.
 */
export type KeDeliveryProjectionVersion = 'ke-delivery-v1';
/**
 * The delivery body of ONE KE ContentVersion: EXACTLY ONE of the four closed kind bodies. The kind is the enclosing response's `artifactKind`; only the two verbatim bodies (concept, fact_node) carry their own `kind` discriminant, the block and page bodies are told apart by their closed key sets. The `properties` below are the union of the four shapes (so every language target renders one flat record whose fields are optional); the `oneOf` is the authoritative rule — a body missing a field of its shape, mixing shapes, or carrying any undeclared key is rejected.
 */
export type KeDeliveryBody = KeDeliveryBody1 & KeDeliveryBody2;
export type KeDeliveryBody1 =
  KePublishedConceptBody | KePublishedFactNodeBody | KeDeliveryBlockBody | KeDeliveryPageBody;
/**
 * The four publishable KE artifact kinds — exactly the kinds that receive an immutable ContentVersion (WAVE5_KE_QB_PLAN §2.2 `artifact_kind`).
 */
export type KeArtifactKind1 = 'concept' | 'fact_node' | 'block' | 'page';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid14 = string;
/**
 * The five fixed KE subjects (Core `KE_SUBJECT_VALUES`, Content Spec §7.3 / §10.2), in order.
 */
export type KeSubject4 = 'matematik' | 'tarih' | 'cografya' | 'vatandaslik' | 'turkce';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid15 = string;
/**
 * Fact Node volatility tier (Core `VOLATILITY_TIER_VALUES`, Content Spec §19.5).
 */
export type KeVolatilityTier3 = 'stable' | 'slow' | 'fast';
/**
 * fact_node only.
 */
export type KeSemver5 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid16 = string;
/**
 * The pinned `page_block.block_version` from the published page body (verbatim, also for a tracking pin).
 */
export type KeSemver6 = string;
/**
 * Version-pinning resolution mode (Core `RESOLUTION_MODE_VALUES`, Content Spec §9.4).
 */
export type KeResolutionMode3 = 'pinned' | 'tracking';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid17 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid18 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid19 = string;
/**
 * The four publishable KE artifact kinds — exactly the kinds that receive an immutable ContentVersion (WAVE5_KE_QB_PLAN §2.2 `artifact_kind`).
 */
export type KeArtifactKind2 = 'concept' | 'fact_node' | 'block' | 'page';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: KE ids are hashed and sorted as text, so exactly one spelling is allowed.
 */
export type KeLowerUuid20 = string;
/**
 * The SOURCE content hash: `content_version.content_hash` = sha256(JCS(published body)), re-verified by the owner before answering. A consumer checks it equals the event payload `contentHash` (T5). Provenance only — never a cache key (C8).
 */
export type KeSha256Hex2 = string;
/**
 * sha256 hex of the UTF-8 RFC 8785 (JCS) canonical JSON of `deliveryBody`; a consumer recomputes it (T5).
 */
export type KeSha256Hex3 = string;
/**
 * The typed failures, carried as the stable `code` of the repository's canonical error taxonomy. `NOT_FOUND` — no ContentVersion with that id. `NOT_DELIVERABLE` — the ContentVersion exists but the `ke-delivery-v1` projection refuses it (T9: `question_type`, `worked_example`, `common_mistake`, a plane mismatch, an unknown block type, a forbidden key/value scan hit, or a page whose pin cannot be resolved unambiguously); a consumer records a HELD entry and never serves it (T5) — not an incident. `INTEGRITY_FAILURE` — the stored body does not hash to `content_version.content_hash` (fail closed; never served). `FORBIDDEN` — the caller is not the allowlisted `content-api` workload (same answer for every other caller).
 */
export type KeContentVersionDeliveryFailureCode = 'NOT_FOUND' | 'NOT_DELIVERABLE' | 'INTEGRITY_FAILURE' | 'FORBIDDEN';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid10 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid11 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid12 = string;
/**
 * A SHA-256 digest as 64 lowercase hex characters (V017 `chk_question_version_content_hash`).
 */
export type QuestionBankSha256Hex4 = string;
/**
 * The typed failures, carried as the stable `code` of the repository's canonical error taxonomy. `NOT_FOUND` — no published QuestionVersion with that id. `FORBIDDEN` — the caller is not the allowlisted `content-api` workload (same answer for every other caller). A stored row that fails its own verification is refused by the owner (fail closed, never served).
 */
export type QuestionBankLearnerQuestionArtifactFailureCode = 'NOT_FOUND' | 'FORBIDDEN';
/**
 * The manifest format discriminant.
 */
export type DeliveryManifestVersion = 'content-delivery.manifest.v1';
/**
 * The pointer (`CURRENT.json`) format discriminant.
 */
export type DeliveryPointerVersion = 'content-delivery.pointer.v1';
/**
 * The artifact kinds of a generation. `catalog`, `topic`, `secure_game_pool` come from the study-content baseline (g0, carried forward by every later generation); `ke_content_version` and `learner_question` are materialized from the Spring publication stream (W6-M).
 */
export type DeliveryArtifactKind = 'catalog' | 'topic' | 'secure_game_pool' | 'ke_content_version' | 'learner_question';
/**
 * `public` — servable by the public delivery routes and stored under `artifacts/`; `secure` — server-only, stored under `secure/`, answered 404 by every public route (never 403, T6). Fixed per kind (see DeliveryManifestEntry): `secure_game_pool` and `learner_question` are always `secure` (D-W6-13); the other kinds always `public`.
 */
export type DeliveryVisibility = 'public' | 'secure';
/**
 * `STUDY_CONTENT_BASELINE` — g0, built from @kpss/study-content (fixed `createdAt` 1970-01-01T00:00:00.000Z so it is reproducible); `MATERIALIZED` — sealed by the materializer from the publication stream (wall-clock `createdAt`).
 */
export type DeliveryManifestOrigin = 'STUDY_CONTENT_BASELINE' | 'MATERIALIZED';
/**
 * `READY` — DELIVERY_READY (T5): fetched from the owner, hash-verified, leak-scan clean and (for a page) closed over its resolved blocks; only a READY public entry is ever served. `HELD` — recorded but never served (a per-artifact `publishSequence` gap, a page waiting for a block, or an owner answer NOT_DELIVERABLE), with `heldReason`.
 */
export type DeliveryEntryStatus = 'READY' | 'HELD';
/**
 * The served generation's `manifestKey`; a loader verifies the manifest hashes to it.
 */
export type DeliverySha256Hex = string;
/**
 * `AnswerShape` of a pool item.
 */
export type DeliveryGamePoolAnswerShape = 'metin' | 'sayi' | 'yil' | 'tarih';
/**
 * `ItemExplanation.kind`.
 */
export type DeliveryGamePoolExplanationKind = 'kural' | 'hata';
/**
 * The public `ke_content_version` artifact (`logicalKey` = the ContentVersion id): EXACTLY the knowledgeEngine.getContentVersionDelivery v1 response, stored verbatim (its artifact key = sha256(JCS(response))). Learner-safe by the ke-delivery-v1 projection.
 */
export type KeContentVersionDeliveryArtifact = KeGetContentVersionDeliveryResponse;
/**
 * The `learner_question` artifact (`logicalKey` = the QuestionVersion id): EXACTLY the questionBank.getLearnerQuestionArtifact v1 response, stored verbatim. SERVER-ONLY in Wave 6 (D-W6-13): always `visibility: secure`, stored under `secure/`, no public route serves it. It still carries no answer key (learner key ban applies).
 */
export type LearnerQuestionDeliveryArtifact = QuestionBankGetLearnerQuestionArtifactResponse;
/**
 * EventEnvelope narrowed to the `game.session.completed` fact in the strict enriched new-producer shape (M9.2). The envelope MAJOR is pinned to this contract's x-contract.version (1). The envelope stays open (tolerant reader); the payload is closed.
 */
export type GameSessionCompletedEvent = EventEnvelope & {
  type: GameSessionCompletedEventType;
  version: GameSessionCompletedEnvelopeVersion;
  payload: GameSessionCompletedPayload;
  /**
   * Legacy correlation seed, bounded for this new producer (the producer stamps it equal to `correlationId`).
   */
  traceId: string;
  /**
   * The producing service identity (Game Core: "kpss-game-api"); bounded so the envelope size is bounded.
   */
  producer: string;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10).
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to `eventId` or `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: GameSessionCompletedAggregateType;
  /**
   * New producer — REQUIRED. The game session id (= `payload.sessionId`).
   */
  aggregateId: string;
};
/**
 * Discriminant literal (= `EVENT_TYPES.GAME_SESSION_COMPLETED`).
 */
export type GameSessionCompletedEventType = 'game.session.completed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); a v1 producer stamps 1.0.0.
 */
export type GameSessionCompletedEnvelopeVersion = string;
/**
 * The game mode of the session (the hand-written `GameMode`).
 */
export type GameSessionCompletedMode = 'hizli-tur';
/**
 * The aggregate kind: one game session.
 */
export type GameSessionCompletedAggregateType = 'game-session';
/**
 * EventEnvelope narrowed to the `notification.created` fact in the strict enriched new-producer shape (M9.2). The envelope MAJOR is pinned to this contract's x-contract.version (1). The envelope stays open (tolerant reader); the payload is closed.
 */
export type NotificationCreatedEvent = EventEnvelope & {
  type: NotificationCreatedEventType;
  version: NotificationCreatedEnvelopeVersion;
  payload: NotificationCreatedPayload;
  /**
   * Legacy correlation seed, bounded for this new producer (the producer stamps it equal to `correlationId`).
   */
  traceId: string;
  /**
   * The producing service identity (Social: "kpss-social-api"); bounded so the envelope size is bounded.
   */
  producer: string;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10).
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to `eventId` or `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: NotificationCreatedAggregateType;
  aggregateId: NotificationSourceKey;
};
/**
 * Discriminant literal for this event contract.
 */
export type NotificationCreatedEventType = 'notification.created';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); a v1 producer stamps 1.0.0.
 */
export type NotificationCreatedEnvelopeVersion = string;
/**
 * The producing context. v1: `social` only.
 */
export type NotificationSourceContext = 'social';
/**
 * Producer-unique key of the causing fact (e.g. the comment id), at most 128 characters. Envelope `aggregateId` = `payload.sourceKey`.
 */
export type NotificationSourceKey = string;
/**
 * What happened (closed v1 vocabulary, D-W11-14). `mention` has no producer and is excluded.
 */
export type NotificationKind = 'social.follow' | 'social.comment' | 'social.like';
/**
 * The aggregate kind: the producer-side fact that caused the notification, identified by `sourceKey`.
 */
export type NotificationCreatedAggregateType = 'notification-source';
/**
 * Where the finalization comes from. `user-finish` — the bearer-scoped user `/finish` route (evidence built by the server from the stored answers; today's scoring). `realtime-game` — a service caller of the internal route (the server re-scores the evidence in order from its stored items).
 */
export type GameCoreFinalizeSessionSource = 'user-finish' | 'realtime-game';
/**
 * `COMMITTED` — this call committed the finalization. `ALREADY_COMMITTED` — an earlier call committed the same `(finalizationVersion, evidenceDigest)` (or, user path only, a result written before migration 0002 exists); the stored result is returned and nothing is written.
 */
export type GameCoreFinalizeSessionStatus = 'COMMITTED' | 'ALREADY_COMMITTED';
/**
 * Lower-case hex sha256 of the canonical JSON of the evidence (keys sorted recursively, array order preserved). Stored as `game_session_finalizations.evidence_digest CHAR(64)`.
 */
export type GameCoreEvidenceDigest = string;
/**
 * The game mode (the hand-written `GameMode` of @kpss/contracts game.ts).
 */
export type GameCoreGameMode = 'hizli-tur';
/**
 * The session scope kind (the discriminant of the hand-written `GameScope`).
 */
export type GameCoreScopeMode = 'karisik' | 'ders' | 'konu';
/**
 * The typed failures. `FINALIZATION_CONFLICT` (409) — a different evidence digest under the stored version, any other version after a commit, or (service path) a pre-0002 stored result; carries `storedVersion`. `SESSION_NOT_FOUND` (404) — no such session for the caller. `SESSION_NOT_FINALIZABLE` (409) — the session is `abandoned` or `expired`. `EVIDENCE_INVALID` (400) — the evidence names an item outside the session, repeats an `itemId`, or violates this schema; nothing is written.
 */
export type GameCoreFinalizeSessionFailureCode =
  'FINALIZATION_CONFLICT' | 'SESSION_NOT_FOUND' | 'SESSION_NOT_FINALIZABLE' | 'EVIDENCE_INVALID';
/**
 * The strict enriched-producer shape for `topic.progress.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type TopicProgressChangedEvent = EventEnvelope & {
  type: TopicProgressChangedEventType;
  version: TopicProgressChangedEnvelopeVersion;
  payload: TopicProgressChangedPayload;
  /**
   * Legacy correlation seed, bounded for this new producer (progress-api stamps it equal to `correlationId`).
   */
  traceId: string;
  /**
   * The producing service identity ("kpss-progress-api"); bounded so the envelope size is bounded.
   */
  producer: string;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). Every fact of one Progress write shares one correlationId.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to `eventId` or `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: LearnerLearningFactsAggregateType;
  /**
   * New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The learner's user id; it always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the materializer and the consumer assert it).
   */
  aggregateId: string;
  /**
   * REQUIRED (§C9 aggregate_version / §C10 stream_sequence). The learner's `learning_fact_stream` sequence, allocated in the same local transaction as the legacy write: a learner's first committed fact is 1, every further fact exactly the previous value + 1 across ALL five fact types, and a rolled-back write consumes nothing. Ordering, idempotency (<= last applied is a duplicate) and gap detection (> last applied + 1 is a GAP) use it.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract (`topic.progress.changed`).
 */
export type TopicProgressChangedEventType = 'topic.progress.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); a v1 producer stamps 1.0.0.
 */
export type TopicProgressChangedEnvelopeVersion = string;
/**
 * The producer-defined write path that changed the row (CLOSED; drives the T20 formula check): `topic_completed` = setTopicCompleted; `mastery_updated` = updateMastery (a caller-supplied score); `cron_mastery` = runCronMastery (emitted only on a value change or the first computation, D-W7-14); `import_backup` = importBackup.
 */
export type TopicProgressChangedCause = 'topic_completed' | 'mastery_updated' | 'cron_mastery' | 'import_backup';
/**
 * The complete state of ONE `user_topic_progress` row after the write, or `null` for a removed row (`deleted: true`). Legacy has no completion timestamp, so none is carried; `masteryComponents` = `TextDigestOrNull` of the PostgreSQL `mastery_components::text` rendering (the bytes the producer reads with `RETURNING mastery_components::text`; `null` iff the JSONB column is SQL NULL): raw JSON never rides the outbox (C32, D-W7-27). `id` and `mastery_input_version` are not carried (the row is keyed by `(userId, topicKey)`; the nightly cron bumps the version with no fact, D-W7-14).
 */
export type TopicProgressFactState = {
  /**
   * `user_topic_progress.is_completed`.
   */
  isCompleted: boolean;
  /**
   * `user_topic_progress.mastery_score` (SMALLINT), exact. 0 with `masteryCalculatedAt = null` means never computed, not a real 0 (C7).
   */
  masteryScore: number;
  masteryComponents: TextDigestOrNull;
  /**
   * `user_topic_progress.mastery_calculated_at`. A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
   */
  masteryCalculatedAt: string | null;
  /**
   * `user_topic_progress.created_at`.
   */
  createdAt: string;
  /**
   * `user_topic_progress.updated_at`.
   */
  updatedAt: string;
} | null;
/**
 * A `TextDigest` of a NULLABLE legacy column, or `null` exactly when the column is SQL NULL (the digest of the empty string is a real digest, never `null`). Same fields and rules as `TextDigest`.
 */
export type TextDigestOrNull = {
  /**
   * Lowercase hex SHA-256 of the UTF-8 bytes of the value.
   */
  sha256: string;
  /**
   * The UTF-8 byte count of the value.
   */
  length: number;
} | null;
/**
 * Discriminant literal of the ONE Wave 7 per-learner stream (T4): the learner's Learning facts across all five datasets. `aggregateId` = the learner's user id; `aggregateVersion` = `learning_fact_stream.last_sequence`, gapless per learner, allocated in the same local transaction as the legacy write.
 */
export type LearnerLearningFactsAggregateType = 'learner_learning_facts';
/**
 * The strict enriched-producer shape for `wrong.answer.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type WrongAnswerChangedEvent = EventEnvelope & {
  type: WrongAnswerChangedEventType;
  version: WrongAnswerChangedEnvelopeVersion;
  payload: WrongAnswerChangedPayload;
  /**
   * Legacy correlation seed, bounded for this new producer (progress-api stamps it equal to `correlationId`).
   */
  traceId: string;
  /**
   * The producing service identity ("kpss-progress-api"); bounded so the envelope size is bounded.
   */
  producer: string;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). Every fact of one Progress write shares one correlationId.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to `eventId` or `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: LearnerLearningFactsAggregateType;
  /**
   * New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The learner's user id; it always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the materializer and the consumer assert it).
   */
  aggregateId: string;
  /**
   * REQUIRED (§C9 aggregate_version / §C10 stream_sequence). The learner's `learning_fact_stream` sequence, allocated in the same local transaction as the legacy write: a learner's first committed fact is 1, every further fact exactly the previous value + 1 across ALL five fact types, and a rolled-back write consumes nothing. Ordering, idempotency (<= last applied is a duplicate) and gap detection (> last applied + 1 is a GAP) use it.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract (`wrong.answer.changed`).
 */
export type WrongAnswerChangedEventType = 'wrong.answer.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); a v1 producer stamps 1.0.0.
 */
export type WrongAnswerChangedEnvelopeVersion = string;
/**
 * The complete state of ONE `wrong_answers` row after the write, or `null` for a removed row. Free text by digest (T19, D-W7-6): `source` = `TextDigestOrNull` of `wrong_answers.source` (TEXT, nullable; `null` iff SQL NULL), `correctReasoning` = `TextDigest` of `wrong_answers.correct_reasoning` (TEXT NOT NULL; a raw string is rejected), `tags` = `TagsDigest` of `wrong_answers.tags` (TEXT[] NOT NULL). `photo_path` (an object-storage pointer) is reduced to `hasPhoto` (data minimisation). Nullability follows the DDL exactly.
 */
export type WrongAnswerFactState = {
  /**
   * `wrong_answers.subject_id` (VARCHAR(128) NOT NULL), raw.
   */
  subjectId: string;
  /**
   * `wrong_answers.topic_id` (VARCHAR(128) NOT NULL), raw. A change re-keys the wrong answer and its yanlis review items in the shadow (C10).
   */
  topicId: string;
  source: TextDigestOrNull;
  /**
   * `wrong_answers.difficulty` (VARCHAR(24) NOT NULL DEFAULT 'orta'), raw and OPEN (documented: kolay / orta / zor).
   */
  difficulty: string;
  /**
   * `wrong_answers.mistake_reason` (VARCHAR(128) NOT NULL): bounded, so it travels inline, raw, 0-128 code points.
   */
  mistakeReason: string;
  correctReasoning: TextDigest;
  tags: TagsDigest;
  /**
   * `wrong_answers.status` (VARCHAR(24) NOT NULL DEFAULT 'acik'), raw and OPEN (documented: acik / cozuldu / arsiv).
   */
  status: string;
  /**
   * `wrong_answers.consecutive_correct` (SMALLINT), exact.
   */
  consecutiveCorrect: number;
  /**
   * `wrong_answers.exam_id` (UUID, nullable), or `null`.
   */
  examId: string | null;
  /**
   * `wrong_answers.photo_path IS NOT NULL`; the pointer itself never leaves progress-api.
   */
  hasPhoto: boolean;
  /**
   * `wrong_answers.created_at`.
   */
  createdAt: string;
  /**
   * `wrong_answers.updated_at`.
   */
  updatedAt: string;
} | null;
/**
 * The strict enriched-producer shape for `sr.review.recorded` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type SrReviewRecordedEvent = EventEnvelope & {
  type: SrReviewRecordedEventType;
  version: SrReviewRecordedEnvelopeVersion;
  payload: SrReviewRecordedPayload;
  /**
   * Legacy correlation seed, bounded for this new producer (progress-api stamps it equal to `correlationId`).
   */
  traceId: string;
  /**
   * The producing service identity ("kpss-progress-api"); bounded so the envelope size is bounded.
   */
  producer: string;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). Every fact of one Progress write shares one correlationId.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to `eventId` or `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: LearnerLearningFactsAggregateType;
  /**
   * New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The learner's user id; it always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the materializer and the consumer assert it).
   */
  aggregateId: string;
  /**
   * REQUIRED (§C9 aggregate_version / §C10 stream_sequence). The learner's `learning_fact_stream` sequence, allocated in the same local transaction as the legacy write: a learner's first committed fact is 1, every further fact exactly the previous value + 1 across ALL five fact types, and a rolled-back write consumes nothing. Ordering, idempotency (<= last applied is a duplicate) and gap detection (> last applied + 1 is a GAP) use it.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract (`sr.review.recorded`).
 */
export type SrReviewRecordedEventType = 'sr.review.recorded';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); a v1 producer stamps 1.0.0.
 */
export type SrReviewRecordedEnvelopeVersion = string;
/**
 * The producer-defined change (CLOSED): `recorded` = a review row was inserted (recordReview, importBackup); `removed` = it disappeared (cascade, importBackup).
 */
export type SrReviewRecordedChange = 'recorded' | 'removed';
/**
 * The complete `sr_reviews` row of a recorded review, or `null` for a removed one (`change: removed`). `sr_reviews` has no `updated_at`; a review row is never edited in legacy, only inserted or removed.
 */
export type SrReviewFactReview = {
  /**
   * `sr_reviews.result` (VARCHAR(24) NOT NULL), raw and OPEN (documented: unuttum / kismen / hatirladim).
   */
  result: string;
  /**
   * `sr_reviews.step_before` (SMALLINT), exact (no ladder CHECK assumed).
   */
  stepBefore: number;
  /**
   * `sr_reviews.step_after` (SMALLINT), exact (no ladder CHECK assumed).
   */
  stepAfter: number;
  /**
   * `sr_reviews.reviewed_at`.
   */
  reviewedAt: string;
} | null;
/**
 * The strict enriched-producer shape for `study.session.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type StudySessionStateChangedEvent = EventEnvelope & {
  type: StudySessionStateChangedEventType;
  version: StudySessionStateChangedEnvelopeVersion;
  payload: StudySessionStateChangedPayload;
  /**
   * Legacy correlation seed, bounded for this new producer (progress-api stamps it equal to `correlationId`).
   */
  traceId: string;
  /**
   * The producing service identity ("kpss-progress-api"); bounded so the envelope size is bounded.
   */
  producer: string;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). Every fact of one Progress write shares one correlationId.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to `eventId` or `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: LearnerLearningFactsAggregateType;
  /**
   * New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The learner's user id; it always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the materializer and the consumer assert it).
   */
  aggregateId: string;
  /**
   * REQUIRED (§C9 aggregate_version / §C10 stream_sequence). The learner's `learning_fact_stream` sequence, allocated in the same local transaction as the legacy write: a learner's first committed fact is 1, every further fact exactly the previous value + 1 across ALL five fact types, and a rolled-back write consumes nothing. Ordering, idempotency (<= last applied is a duplicate) and gap detection (> last applied + 1 is a GAP) use it.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract (`study.session.state.changed`).
 */
export type StudySessionStateChangedEventType = 'study.session.state.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); a v1 producer stamps 1.0.0.
 */
export type StudySessionStateChangedEnvelopeVersion = string;
/**
 * The complete state of ONE `study_sessions` row after the write (C4: unlike `study.session.changed` v1 it carries `task_id`, `source` (as `TextDigestOrNull` of the nullable TEXT column, `null` iff SQL NULL) and `created_at`, so the mirror reproduces the legacy row and `LegacyMasteryRecompute` ordering), or `null` for a removed row.
 */
export type StudySessionFactState = {
  /**
   * `study_sessions.date` (DATE NOT NULL; a Europe/Istanbul calendar day), as LegacyDate.
   */
  date: string;
  /**
   * `study_sessions.subject_id` (VARCHAR(128) NOT NULL), raw.
   */
  subjectId: string;
  /**
   * `study_sessions.topic_id` (VARCHAR(128) NOT NULL), raw.
   */
  topicId: string;
  /**
   * `study_sessions.task_id` (UUID, nullable; a soft reference to a Planner task), or `null`.
   */
  taskId: string | null;
  /**
   * `study_sessions.question_count` (SMALLINT), exact.
   */
  questionCount: number;
  /**
   * `study_sessions.correct` (SMALLINT), exact.
   */
  correct: number;
  /**
   * `study_sessions.wrong` (SMALLINT), exact.
   */
  wrong: number;
  /**
   * `study_sessions.blank` (SMALLINT), exact.
   */
  blank: number;
  /**
   * `study_sessions.duration_min` (SMALLINT, nullable). An integer in -32768..32767 (LegacySmallint), or `null` when the column is SQL NULL.
   */
  durationMin: number | null;
  source: TextDigestOrNull;
  /**
   * `study_sessions.created_at` (the table has no `updated_at`).
   */
  createdAt: string;
} | null;
/**
 * The strict enriched-producer shape for `sr.item.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type SrItemStateChangedEvent = EventEnvelope & {
  type: SrItemStateChangedEventType;
  version: SrItemStateChangedEnvelopeVersion;
  payload: SrItemStateChangedPayload;
  /**
   * Legacy correlation seed, bounded for this new producer (progress-api stamps it equal to `correlationId`).
   */
  traceId: string;
  /**
   * The producing service identity ("kpss-progress-api"); bounded so the envelope size is bounded.
   */
  producer: string;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). Every fact of one Progress write shares one correlationId.
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to `eventId` or `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: LearnerLearningFactsAggregateType;
  /**
   * New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The learner's user id; it always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the materializer and the consumer assert it).
   */
  aggregateId: string;
  /**
   * REQUIRED (§C9 aggregate_version / §C10 stream_sequence). The learner's `learning_fact_stream` sequence, allocated in the same local transaction as the legacy write: a learner's first committed fact is 1, every further fact exactly the previous value + 1 across ALL five fact types, and a rolled-back write consumes nothing. Ordering, idempotency (<= last applied is a duplicate) and gap detection (> last applied + 1 is a GAP) use it.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract (`sr.item.state.changed`).
 */
export type SrItemStateChangedEventType = 'sr.item.state.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); a v1 producer stamps 1.0.0.
 */
export type SrItemStateChangedEnvelopeVersion = string;
/**
 * The complete state of ONE `sr_items` row after the write (C4: unlike `review.item.changed` v1 it carries `created_at` / `updated_at` and the raw, undegraded values), or `null` for a removed row.
 */
export type SrItemFactState = {
  /**
   * `sr_items.ref_type` (VARCHAR(24) NOT NULL), raw and OPEN (documented: konu / yanlis).
   */
  refType: string;
  /**
   * `sr_items.topic_id` (VARCHAR(128), nullable; `null` for a yanlis item). A string of 0-128 code points (LegacyKey128), or `null` when the column is SQL NULL.
   */
  topicId: string | null;
  /**
   * `sr_items.wrong_answer_id` (UUID, nullable), or `null`.
   */
  wrongAnswerId: string | null;
  /**
   * `sr_items.current_step` (SMALLINT), exact; the documented ladder is 1 / 3 / 7 / 14 / 30, but an off-ladder step in a pre-CHECK table is carried as is (T22 b).
   */
  currentStep: number;
  /**
   * `sr_items.next_review_date` (DATE NOT NULL; a UTC calendar date, C17), as LegacyDate.
   */
  nextReviewDate: string;
  /**
   * `sr_items.status` (VARCHAR(24) NOT NULL), raw and OPEN (documented: aktif / kalici / donduruldu).
   */
  status: string;
  /**
   * `sr_items.lapse_count` (SMALLINT), exact (negative values included).
   */
  lapseCount: number;
  /**
   * `sr_items.created_at`.
   */
  createdAt: string;
  /**
   * `sr_items.updated_at`.
   */
  updatedAt: string;
} | null;
/**
 * One element of a raw `wrong_answers.tags` value in the baseline response, exactly as PostgreSQL `to_jsonb(tags)` renders it: a text, a SQL NULL element (JSON `null`, distinct from the text 'NULL'), or a sub-array (a TEXT[] value may be multi-dimensional: rectangular, at most 6 dimensions, which PostgreSQL enforces). The common case is a flat array of strings.
 */
export type LegacyTagsElement = string | null | LegacyTagsElement[];
/**
 * The strict enriched-producer shape for `planner.program-day.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `planner_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type PlannerProgramDayStateChangedEvent = EventEnvelope & {
  type: PlannerProgramDayStateChangedEventType;
  version: PlannerProgramDayStateChangedEnvelopeVersion;
  payload: PlannerProgramDayStateChangedPayload;
  /**
   * Legacy correlation seed, bounded for this new producer (planner-api stamps it equal to `correlationId`).
   */
  traceId: string;
  /**
   * The producing service identity ("kpss-planner-api"); bounded so the envelope size is bounded.
   */
  producer: string;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). Every fact of one Planner write shares one correlationId (the one of that write's `planner.day.changed` facts).
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to `eventId` or `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: LearnerPlannerFactsAggregateType;
  /**
   * New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The learner's user id; it always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the materializer and the consumer assert it).
   */
  aggregateId: string;
  /**
   * REQUIRED (§C9 aggregate_version / §C10 stream_sequence). The learner's `planner_fact_stream` sequence, allocated in the same local transaction as the legacy write (upsert-then-lock, always AFTER the `planner_stream` lock): a learner's first committed fact is 1, every further fact exactly the previous value + 1 across BOTH Planner fact types, and a rolled-back write consumes nothing. Ordering, idempotency (<= last applied is a duplicate) and gap detection (> last applied + 1 is a GAP) use it.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract (`planner.program-day.state.changed`).
 */
export type PlannerProgramDayStateChangedEventType = 'planner.program-day.state.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); a v1 producer stamps 1.0.0.
 */
export type PlannerProgramDayStateChangedEnvelopeVersion = string;
/**
 * The legacy Planner writer whose statement wrote the row (T4), shared by both Planner facts: `provisioned` = ensureProvisioned, `task_status_set` = setTaskStatus, `rest_day` = declareRestDay, `carryover` = carryOverPendingTasks, `sealed` = sealDay, `reconciled` = reconcileTasks, `appended` = appendTask, `imported` = importProgram. Producer-defined and CLOSED: a new value is a new version.
 */
export type PlannerFactCause =
  'provisioned' | 'task_status_set' | 'rest_day' | 'carryover' | 'sealed' | 'reconciled' | 'appended' | 'imported';
/**
 * Discriminant literal of the ONE Wave 8 per-learner Planner fact stream (T4): the learner's `program_days` and `tasks` row states. `aggregateId` = the learner's user id; `aggregateVersion` = `planner_fact_stream.last_sequence`, gapless per learner, allocated in the same local transaction as the legacy write. Distinct from `learner_planner_days` (`planner.day.changed` v1), which is untouched.
 */
export type LearnerPlannerFactsAggregateType = 'learner_planner_facts';
/**
 * The strict enriched-producer shape for `planner.task.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `planner_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
 */
export type PlannerTaskStateChangedEvent = EventEnvelope & {
  type: PlannerTaskStateChangedEventType;
  version: PlannerTaskStateChangedEnvelopeVersion;
  payload: PlannerTaskStateChangedPayload;
  /**
   * Legacy correlation seed, bounded for this new producer (planner-api stamps it equal to `correlationId`).
   */
  traceId: string;
  /**
   * The producing service identity ("kpss-planner-api"); bounded so the envelope size is bounded.
   */
  producer: string;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10). Every fact of one Planner write shares one correlationId (the one of that write's `planner.day.changed` facts).
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to `eventId` or `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: LearnerPlannerFactsAggregateType;
  /**
   * New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The learner's user id; it always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the materializer and the consumer assert it).
   */
  aggregateId: string;
  /**
   * REQUIRED (§C9 aggregate_version / §C10 stream_sequence). The learner's `planner_fact_stream` sequence, allocated in the same local transaction as the legacy write (upsert-then-lock, always AFTER the `planner_stream` lock): a learner's first committed fact is 1, every further fact exactly the previous value + 1 across BOTH Planner fact types, and a rolled-back write consumes nothing. Ordering, idempotency (<= last applied is a duplicate) and gap detection (> last applied + 1 is a GAP) use it.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract (`planner.task.state.changed`).
 */
export type PlannerTaskStateChangedEventType = 'planner.task.state.changed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); a v1 producer stamps 1.0.0.
 */
export type PlannerTaskStateChangedEnvelopeVersion = string;
/**
 * The inputs `decideTaskCarry` really used for the carried source task (T4, T10), so `LegacyCarryDecision` replays bit-exactly without a progress read: `completedQuestions` = the value legacy used (`questionCounts.get(id) ?? 0`; 0 when no progress read was made), `carryCountBefore` = the source's `carry_count` before the write, `targetQuestionsBefore` = its `target_questions` before the write. `null` on every fact that is not the source-task fact of a carry.
 */
export type PlannerTaskCarryInput = {
  /**
   * The completed-question total legacy used for this task (`questionCounts.get(id) ?? 0`), exact: any integer legacy received (no range assumed beyond the IEEE-754 safe integers).
   */
  completedQuestions: number;
  /**
   * The source task's `carry_count` before the write (SMALLINT), exact.
   */
  carryCountBefore: number;
  /**
   * The source task's `target_questions` before the write (SMALLINT, nullable). An integer in -32768..32767 (LegacySmallint), or `null` when the column is SQL NULL.
   */
  targetQuestionsBefore: number | null;
} | null;
/**
 * The input the reconcile decision really used (T4, T10 `LegacyReconcileDecision`): `progressTotal` = `counts.get(id) ?? 0`. `null` on every fact that is not a `reconciled` fact.
 */
export type PlannerTaskReconcileInput = {
  /**
   * The progress total legacy compared with `target_questions` (`counts.get(id) ?? 0`), exact: any integer legacy received (IEEE-754 safe integers).
   */
  progressTotal: number;
} | null;
/**
 * The source.
 */
export type AiLearnerContextSourceName =
  'progress.study_sessions' | 'planner.days' | 'assessment.exams' | 'progress.review_items';
/**
 * The source freshness.
 */
export type AiLearnerContextFreshness = 'fresh' | 'stale' | 'warming';
/**
 * The confirmation mode of the tool.
 */
export type AiToolConfirmationMode = 'confirm_required' | 'suggest_only';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid13 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid14 = string;
/**
 * The closed list of scoring rule kinds (= the V022 CHECK). `NET_WRONG_PENALTY`: per section `net = correct - wrong / wrongAnswersPerDeduction` (blank = 0), exact at `netScale`. A new kind is a new contract version.
 */
export type ExamScoringRuleKind = 'NET_WRONG_PENALTY';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid15 = string;
/**
 * The attempt state (= the V021 `attempt.status` CHECK). `STARTED`: selections may still be recorded or replaced; `SUBMITTED`: graded, immutable.
 */
export type AssessmentAttemptStatus = 'STARTED' | 'SUBMITTED';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid16 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid17 = string;
/**
 * Where a stored result comes from (= the V021 `assessment_result.origin` CHECK): a graded Spring attempt, or one legacy exams-api deneme migrated as a baseline (never a fabricated attempt).
 */
export type AssessmentResultOrigin = 'SPRING_ATTEMPT' | 'MIGRATION_BASELINE';
/**
 * EventEnvelope narrowed to the `assessment.attempt.completed` fact in the strict enriched new-producer shape (as `assessment.exam.changed` v1: lineage + aggregate identity + a REQUIRED `aggregateVersion`). The envelope MAJOR is pinned to this contract's x-contract.version (1). The envelope stays open (tolerant reader); the payload is closed. Every envelope string is bounded so the whole envelope is bounded.
 */
export type AssessmentAttemptCompletedEvent = EventEnvelope & {
  type: AssessmentAttemptCompletedEventType;
  version: AssessmentAttemptCompletedEnvelopeVersion;
  payload: AssessmentAttemptCompletedPayload;
  /**
   * Legacy correlation seed, bounded for this new producer (the foundation stamps it equal to `correlationId`).
   */
  traceId: string;
  /**
   * The producing service identity (Spring Assessment: "kpss-platform-assessment"); bounded so the envelope size is bounded.
   */
  producer: string;
  /**
   * New producer — REQUIRED, strict bounded LineageId (§O10).
   */
  correlationId: string;
  /**
   * New producer — REQUIRED key; `null` only at a genuine root (a submit is a root fact). NEVER equal to `eventId` or `correlationId` (§O10).
   */
  causationId: string | null;
  aggregateType: AssessmentAttemptCompletedAggregateType;
  /**
   * New producer — REQUIRED. The attempt id; always equals `payload.attemptId` (a cross-field rule checked by `hasAssessmentAttemptCompletedAggregateIdentity`).
   */
  aggregateId: string;
  /**
   * REQUIRED. Always 1: completion is the attempt aggregate's first and only fact in v1.
   */
  aggregateVersion: number;
};
/**
 * Discriminant literal for this event contract — the semantic fact 'one attempt was submitted and graded'.
 */
export type AssessmentAttemptCompletedEventType = 'assessment.attempt.completed';
/**
 * Envelope contract version — MAJOR must equal this contract's x-contract.version (1); a v1 producer stamps 1.0.0.
 */
export type AssessmentAttemptCompletedEnvelopeVersion = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid18 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid19 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid20 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid21 = string;
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid22 = string;
/**
 * The aggregate kind: one Assessment attempt.
 */
export type AssessmentAttemptCompletedAggregateType = 'assessment_attempt';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid23 = string;
/**
 * The question subject — exactly the V017 `chk_question_subject` list (the five fixed KE subjects), in order.
 */
export type QuestionBankSubject1 = 'matematik' | 'tarih' | 'cografya' | 'vatandaslik' | 'turkce';
/**
 * How a result section maps onto the Curriculum (= the V021 `result_section.mapping_status` CHECK, D-W9-4): `MAPPED` (a legacy subject id resolved through Curriculum v1 `legacy_subject_id`), `UNMAPPED` (kept verbatim, no invented mapping), `NOT_APPLICABLE` (a Spring attempt section, keyed by its Question Bank subject).
 */
export type AssessmentSectionMappingStatus = 'MAPPED' | 'UNMAPPED' | 'NOT_APPLICABLE';
/**
 * The question subject — exactly the V017 `chk_question_subject` list (the five fixed KE subjects), in order.
 */
export type QuestionBankSubject2 = 'matematik' | 'tarih' | 'cografya' | 'vatandaslik' | 'turkce';
/**
 * A UUID in its canonical LOWERCASE hyphenated text form (PostgreSQL `uuid::text`, Java `UUID.toString()`). Uppercase is rejected, never lower-cased into validity: Question Bank ids are hashed and sorted as text.
 */
export type QuestionBankLowerUuid24 = string;
/**
 * The deterministic per-question grade (T6): `CORRECT` iff the selected option is the keyed option, `BLANK` iff nothing was selected, else `WRONG`.
 */
export type AssessmentAttemptOutcome = 'CORRECT' | 'WRONG' | 'BLANK';
/**
 * Expected answer shape of a game item (matches hand-written `AnswerShape`).
 */
export type RealtimeGameAnswerShape = 'yil' | 'tarih' | 'sayi' | 'metin';
/**
 * Server-computed verdict for the learner's already-locked submission (`right` | `wrong` | `timeout`). Never names the correct option.
 */
export type RealtimeGameAnswerVerdict = 'right' | 'wrong' | 'timeout';
/**
 * Finalization progress reported to the client (§RT23): `pending_confirmation` is never reported as confirmed.
 */
export type RealtimeGameFinalizeState = 'pending_confirmation' | 'confirmed' | 'rejected';
/**
 * Typed terminal outcome on session termination (D-W12-7, D-W12-8, D-W12-17, D-W12-18).
 */
export type RealtimeGameTerminationOutcome =
  | 'finished'
  | 'expired'
  | 'safe-terminated'
  | 'identity-mismatch'
  | 'start-rejected'
  | 'overloaded'
  | 'draining'
  | 'protocol-error';
/**
 * Server-only live session state stored in a §RT22 Class-C checkpoint.
 */
export type RealtimeGameCheckpointStatus = 'active' | 'finalizing' | 'safe-terminated' | 'finished' | 'expired';
/**
 * The game mode (the hand-written `GameMode` of @kpss/contracts game.ts).
 */
export type GameCoreGameMode1 = 'hizli-tur';
/**
 * The game mode (the hand-written `GameMode` of @kpss/contracts game.ts).
 */
export type GameCoreGameMode2 = 'hizli-tur';
/**
 * `RESERVE_CONFLICT` (409) — same `(userId, reserveRequestId)` reused with a different `mode` or `scope`. `RESERVE_INVALID` (400) — malformed request or forbidden `userId` field. `INSUFFICIENT_QUESTIONS` (400) — selected scope has fewer than the required items.
 */
export type GameCoreReserveRealtimeSessionFailureCode =
  'RESERVE_CONFLICT' | 'RESERVE_INVALID' | 'INSUFFICIENT_QUESTIONS';

/**
 * Aggregate root for the KPSS-OS language-neutral contract pipeline (M9.1 / M11 deliverable 1). Code generators (TypeScript / Java / Kotlin / Go) run against a resolved bundle of THIS document; every named contract type comes from the modular schema resources under shared/ events/ commands/ queries/, referenced by canonical absolute $id. This aggregate object is a generation + coverage vehicle only — it is never instantiated at runtime. Every canonical schema resource MUST be reachable from here (contracts/codegen/registry.mjs enforces exact coverage).
 */
export interface KpssNeutralContracts {
  eventEnvelope: EventEnvelope;
  enrichedEventEnvelope: EnrichedEventEnvelope;
  srItem: SrItem;
  accountStanding: AccountStanding;
  studySessionCompletedEvent: StudySessionCompletedEvent;
  studySessionCompletedEventV2: StudySessionCompletedV2Event;
  accountRegisteredEvent: AccountRegisteredEvent;
  accountStatusChangedEvent: AccountStatusChangedEvent;
  accountDeletionRequestedEvent: AccountDeletionRequestedEvent;
  accountDeletionCancelledEvent: AccountDeletionCancelledEvent;
  accountRestrictionsChangedEvent: AccountRestrictionsChangedEvent;
  submitSrReviewRequest: SubmitSrReviewRequest;
  submitSrReviewResponse: SubmitSrReviewResponse;
  requestAccountDeletionResponse: RequestAccountDeletionResponse;
  suspendAccountRequest: SuspendAccountRequest;
  suspendAccountResponse: SuspendAccountResponse;
  reactivateAccountRequest: ReactivateAccountRequest;
  reactivateAccountResponse: ReactivateAccountResponse;
  getDueReviewsSummaryRequest: GetDueReviewsSummaryRequest;
  getDueReviewsSummaryResponse: GetDueReviewsSummaryResponse;
  publishExamVersionRequest: PublishExamVersionRequest;
  publishExamVersionResponse: PublishExamVersionResponse;
  publishCurriculumVersionRequest: PublishCurriculumVersionRequest;
  publishCurriculumVersionResponse: PublishCurriculumVersionResponse;
  createPreparationRequest: CreatePreparationRequest;
  createPreparationResponse: CreatePreparationResponse;
  getExamVersionRequest: GetExamVersionRequest;
  getExamVersionResponse: GetExamVersionResponse;
  getCurriculumVersionRequest: GetCurriculumVersionRequest;
  getCurriculumVersionResponse: GetCurriculumVersionResponse;
  getPreparationRequest: GetPreparationRequest;
  getPreparationResponse: GetPreparationResponse;
  getSelectedPreparationRequest: GetSelectedPreparationRequest;
  getSelectedPreparationResponse: GetSelectedPreparationResponse;
  getSelectedPreparationFailureCode: GetSelectedPreparationFailureCode;
  getMigratedBaselinePreparationRequest: GetMigratedBaselinePreparationRequest;
  getMigratedBaselinePreparationResponse: GetMigratedBaselinePreparationResponse;
  getMigratedBaselinePreparationFailureCode: GetMigratedBaselinePreparationFailureCode;
  getMaterializationEligibilityRequest: GetMaterializationEligibilityRequest;
  getMaterializationEligibilityResponse: GetMaterializationEligibilityResponse;
  getMaterializationEligibilityFailureCode: GetMaterializationEligibilityFailureCode;
  examVersionPublishedEvent: ExamVersionPublishedEvent;
  curriculumVersionPublishedEvent: CurriculumVersionPublishedEvent;
  preparationCreatedEvent: PreparationCreatedEvent;
  studySessionChangedEvent: StudySessionChangedEvent;
  getStudySessionSnapshotRequest: GetStudySessionSnapshotRequest;
  getStudySessionSnapshotResponse: GetStudySessionSnapshotResponse;
  getStudySessionSnapshotFailureCode: GetStudySessionSnapshotFailureCode;
  plannerDayChangedEvent: PlannerDayChangedEvent;
  getPlannerDaySnapshotRequest: GetPlannerDaySnapshotRequest;
  getPlannerDaySnapshotResponse: GetPlannerDaySnapshotResponse;
  getPlannerDaySnapshotFailureCode: GetPlannerDaySnapshotFailureCode;
  assessmentExamChangedEvent: AssessmentExamChangedEvent;
  getAssessmentExamSnapshotRequest: GetAssessmentExamSnapshotRequest;
  getAssessmentExamSnapshotResponse: GetAssessmentExamSnapshotResponse;
  getAssessmentExamSnapshotFailureCode: GetAssessmentExamSnapshotFailureCode;
  reviewItemChangedEvent: ReviewItemChangedEvent;
  getReviewItemSnapshotRequest: GetReviewItemSnapshotRequest;
  getReviewItemSnapshotResponse: GetReviewItemSnapshotResponse;
  getReviewItemSnapshotFailureCode: GetReviewItemSnapshotFailureCode;
  insightChangedEvent: InsightChangedEvent;
  getInsightSnapshotRequest: GetInsightSnapshotRequest;
  getInsightSnapshotResponse: GetInsightSnapshotResponse;
  getInsightSnapshotFailureCode: GetInsightSnapshotFailureCode;
  getLearnerHomeRequest: GetLearnerHomeRequest;
  getLearnerHomeResponse: GetLearnerHomeResponse;
  getLegacyLearnerStateEvidenceRequest: GetLegacyLearnerStateEvidenceRequest;
  getLegacyLearnerStateEvidenceResponse: GetLegacyLearnerStateEvidenceResponse;
  legacyLearnerStateEvidence: LegacyLearnerStateEvidence;
  legacyLearnerStateOwner: LegacyLearnerStateOwner;
  legacyLearnerStateDataset: LegacyLearnerStateDataset;
  keStatus: KeStatus;
  keSubject: KeSubject;
  keVolatilityTier: KeVolatilityTier;
  keResolutionMode: KeResolutionMode;
  keBlockPlane: KeBlockPlane;
  keReviewOutcome: KeReviewOutcome;
  keValidationResultKind: KeValidationResultKind;
  keConceptLifecycleOp: KeConceptLifecycleOp;
  keRfcStage: KeRfcStage;
  knowledgeEngineRole: KeRole;
  keArtifactKind: KeArtifactKind;
  keContentVersionOrigin: KeContentVersionOrigin;
  kePublishedAtSource: KePublishedAtSource;
  keAuthoringOp: KeAuthoringOp;
  keAuthoringTable: KeAuthoringTable;
  kePublishedArtifactBody: KePublishedArtifactBody;
  kePublishedConceptBody: KePublishedConceptBody;
  kePublishedFactNodeBody: KePublishedFactNodeBody;
  kePublishedBlockBody: KePublishedBlockBody;
  kePublishedPageBody: KePublishedPageBody;
  keLegacyMutationRecordedEvent: KeLegacyMutationRecordedEvent;
  keLegacyFactFailureCode: KeLegacyFactFailureCode;
  keContentVersionPublishedEvent: KeContentVersionPublishedEvent;
  keGetAuthoringSnapshotRequest: KeGetAuthoringSnapshotRequest;
  keGetAuthoringSnapshotResponse: KeGetAuthoringSnapshotResponse;
  keAuthoringSnapshotFailureCode: KeAuthoringSnapshotFailureCode;
  keGetConceptUsabilityRequest: KeGetConceptUsabilityRequest;
  keGetConceptUsabilityResponse: KeGetConceptUsabilityResponse;
  keConceptUsabilityFailureCode: KeConceptUsabilityFailureCode;
  questionBankCreateQuestionRequest: QuestionBankCreateQuestionRequest;
  questionBankCreateQuestionResponse: QuestionBankCreateQuestionResponse;
  questionBankDraft: QuestionBankDraft;
  questionBankDraftOption: QuestionBankDraftOption;
  questionBankExamMapping: QuestionBankExamMapping;
  questionBankPublishedOption: QuestionBankPublishedOption;
  questionBankSubject: QuestionBankSubject;
  questionBankStatus: QuestionBankStatus;
  questionBankDifficulty: QuestionBankDifficulty;
  questionBankRationaleReleasePolicy: QuestionBankRationaleReleasePolicy;
  questionBankCommandFailureCode: QuestionBankCommandFailureCode;
  questionBankReviseQuestionRequest: QuestionBankReviseQuestionRequest;
  questionBankReviseQuestionResponse: QuestionBankReviseQuestionResponse;
  questionBankSubmitQuestionForReviewRequest: QuestionBankSubmitQuestionForReviewRequest;
  questionBankSubmitQuestionForReviewResponse: QuestionBankSubmitQuestionForReviewResponse;
  questionBankReviewQuestionRequest: QuestionBankReviewQuestionRequest;
  questionBankReviewQuestionResponse: QuestionBankReviewQuestionResponse;
  questionBankReviewOutcome: QuestionBankReviewOutcome;
  questionBankPublishQuestionRequest: QuestionBankPublishQuestionRequest;
  questionBankPublishQuestionResponse: QuestionBankPublishQuestionResponse;
  questionBankQuestionVersionPublishedEvent: QuestionBankQuestionVersionPublishedEvent;
  questionBankQuestionOrigin: QuestionBankQuestionOrigin;
  questionBankPublishedQuestionBody: QuestionBankPublishedQuestionBody;
  learnerQuestionArtifact: LearnerQuestionArtifact;
  attemptServingQuestionSnapshot: AttemptServingQuestionSnapshot;
  secureGradingArtifact: SecureGradingArtifact;
  secureGradingAnswerKey: SecureGradingAnswerKey;
  keAssessmentLearnerProjection: KeAssessmentLearnerProjection;
  keAssessmentLearnerOption: KeAssessmentLearnerOption;
  keAssessmentLearnerEdge: KeAssessmentLearnerEdge;
  keAssessmentLearnerEdgeType: KeAssessmentLearnerEdgeType;
  keDeliveryProjectionVersion: KeDeliveryProjectionVersion;
  keDeliveryBody: KeDeliveryBody;
  keDeliveryBlockBody: KeDeliveryBlockBody;
  keDeliveryPageBody: KeDeliveryPageBody;
  keDeliveryResolvedBlock: KeDeliveryResolvedBlock;
  keGetContentVersionDeliveryRequest: KeGetContentVersionDeliveryRequest;
  keGetContentVersionDeliveryResponse: KeGetContentVersionDeliveryResponse;
  keContentVersionDeliveryFailureCode: KeContentVersionDeliveryFailureCode;
  questionBankGetLearnerQuestionArtifactRequest: QuestionBankGetLearnerQuestionArtifactRequest;
  questionBankGetLearnerQuestionArtifactResponse: QuestionBankGetLearnerQuestionArtifactResponse;
  questionBankLearnerQuestionArtifactFailureCode: QuestionBankLearnerQuestionArtifactFailureCode;
  deliveryManifestVersion: DeliveryManifestVersion;
  deliveryPointerVersion: DeliveryPointerVersion;
  deliveryArtifactKind: DeliveryArtifactKind;
  deliveryVisibility: DeliveryVisibility;
  deliveryManifestOrigin: DeliveryManifestOrigin;
  deliveryEntryStatus: DeliveryEntryStatus;
  deliveryManifest: DeliveryManifest;
  deliveryManifestSources: DeliveryManifestSources;
  deliveryBackboneCursors: DeliveryBackboneCursors;
  deliveryBackboneCursor: DeliveryBackboneCursor;
  deliveryManifestEntry: DeliveryManifestEntry;
  deliveryPointer: DeliveryPointer;
  deliveryContentVersion: DeliveryContentVersion;
  deliveryCatalogArtifact: DeliveryCatalogArtifact;
  deliveryCatalogSubject: DeliveryCatalogSubject;
  deliveryCatalogTopic: DeliveryCatalogTopic;
  deliveryTopicArtifact: DeliveryTopicArtifact;
  deliveryTopicSection: DeliveryTopicSection;
  deliverySecureGamePoolArtifact: DeliverySecureGamePoolArtifact;
  deliveryGamePoolItem: DeliveryGamePoolItem;
  deliveryGamePoolAnswerShape: DeliveryGamePoolAnswerShape;
  deliveryGamePoolExplanation: DeliveryGamePoolExplanation;
  deliveryGamePoolExplanationKind: DeliveryGamePoolExplanationKind;
  keContentVersionDeliveryArtifact: KeContentVersionDeliveryArtifact;
  learnerQuestionDeliveryArtifact: LearnerQuestionDeliveryArtifact;
  gameSessionCompletedEvent: GameSessionCompletedEvent;
  notificationCreatedEvent: NotificationCreatedEvent;
  gameCoreFinalizeSessionRequest: GameCoreFinalizeSessionRequest;
  gameCoreFinalizeSessionResponse: GameCoreFinalizeSessionResponse;
  gameCoreFinalizeSessionFailure: GameCoreFinalizeSessionFailure;
  gameCoreFinalizeSessionFailureCode: GameCoreFinalizeSessionFailureCode;
  topicProgressChangedEvent: TopicProgressChangedEvent;
  wrongAnswerChangedEvent: WrongAnswerChangedEvent;
  srReviewRecordedEvent: SrReviewRecordedEvent;
  studySessionStateChangedEvent: StudySessionStateChangedEvent;
  srItemStateChangedEvent: SrItemStateChangedEvent;
  getLearningBaselineRequest: GetLearningBaselineRequest;
  getLearningBaselineResponse: GetLearningBaselineResponse;
  plannerProgramDayStateChangedEvent: PlannerProgramDayStateChangedEvent;
  plannerTaskStateChangedEvent: PlannerTaskStateChangedEvent;
  getPlannerBaselineRequest: GetPlannerBaselineRequest;
  getPlannerBaselineResponse: GetPlannerBaselineResponse;
  getAiLearnerContextRequest: GetAiLearnerContextRequest;
  getAiLearnerContextResponse: GetAiLearnerContextResponse;
  aiLearnerContextSourceFreshness: AiLearnerContextSourceFreshness;
  aiLearnerContextTask: AiLearnerContextTask;
  aiLearnerContextExam: AiLearnerContextExam;
  aiToolInvocation: AiToolInvocation;
  examScoringPolicy: ExamScoringPolicy;
  learnerAttemptView: LearnerAttemptView;
  learnerResultView: LearnerResultView;
  historicalResultView: HistoricalResultView;
  startAttemptRequest: StartAttemptRequest;
  recordAnswerRequest: RecordAnswerRequest;
  assessmentAttemptCompletedEvent: AssessmentAttemptCompletedEvent;
  getHistoricalResultsBaselineRequest: GetHistoricalResultsBaselineRequest;
  getHistoricalResultsBaselineResponse: GetHistoricalResultsBaselineResponse;
  learnerAttemptQuestion: LearnerAttemptQuestion;
  learnerAttemptResponse: LearnerAttemptResponse;
  learnerResultSection: LearnerResultSection;
  historicalResultSection: HistoricalResultSection;
  assessmentAttemptCompletedSection: AssessmentAttemptCompletedSection;
  assessmentAttemptCompletedQuestion: AssessmentAttemptCompletedQuestion;
  historicalBaselineUser: HistoricalBaselineUser;
  realtimeGameAnswerShape: RealtimeGameAnswerShape;
  realtimeGameAnswerVerdict: RealtimeGameAnswerVerdict;
  realtimeGameFinalizeState: RealtimeGameFinalizeState;
  realtimeGameTerminationOutcome: RealtimeGameTerminationOutcome;
  realtimeGameCheckpointStatus: RealtimeGameCheckpointStatus;
  realtimeGameHelloStart: RealtimeGameHelloStart;
  realtimeGameHelloMessage: RealtimeGameHelloMessage;
  realtimeGameResumeMessage: RealtimeGameResumeMessage;
  realtimeGameAnswerMessage: RealtimeGameAnswerMessage;
  realtimeGameLeaveMessage: RealtimeGameLeaveMessage;
  realtimeGamePingMessage: RealtimeGamePingMessage;
  realtimeGameWelcomeMessage: RealtimeGameWelcomeMessage;
  realtimeGameQuestionItem: RealtimeGameQuestionItem;
  realtimeGameQuestionMessage: RealtimeGameQuestionMessage;
  realtimeGameAnswerResultMessage: RealtimeGameAnswerResultMessage;
  realtimeGameFinalizeStatusMessage: RealtimeGameFinalizeStatusMessage;
  realtimeGameTerminatedMessage: RealtimeGameTerminatedMessage;
  realtimeGameErrorMessage: RealtimeGameErrorMessage;
  realtimeGamePongMessage: RealtimeGamePongMessage;
  realtimeGameServerItem: RealtimeGameServerItem;
  realtimeGameCheckpoint: RealtimeGameCheckpoint;
  gameCoreReserveRealtimeSessionRequest: GameCoreReserveRealtimeSessionRequest;
  gameCoreReserveRealtimeSessionAnswerKey: GameCoreReserveRealtimeSessionAnswerKey;
  gameCoreReserveRealtimeSessionItem: GameCoreReserveRealtimeSessionItem;
  gameCoreReserveRealtimeSessionResponse: GameCoreReserveRealtimeSessionResponse;
  gameCoreReserveRealtimeSessionFailureCode: GameCoreReserveRealtimeSessionFailureCode;
  gameCoreReserveRealtimeSessionFailure: GameCoreReserveRealtimeSessionFailure;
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
 * The current application-level standing of one account, keyed by the Supabase Auth `sub`. The minimum semantically-complete standing fact: who the account is and whether it is allowed to operate. Carries no credentials, no profile data, no Knowledge Engine role (`profiles.ke_role` stays outside this context — §FTA6 / §M12.1), and no email.
 */
export interface AccountStanding {
  /**
   * The account's canonical identity: the Supabase Auth JWT `sub` as a plain UUID value. NOT a foreign key, NOT a cascade target (§D2.1 / §SEC4). Supabase Auth remains the identity authority (§FTA7).
   */
  userId: string;
  standing: AccountStandingState;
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
/**
 * Bounded payload: stable identifiers only (§C9.1). Field NAMES are unchanged from v1 (`subjectId` / `topicId`, matching the live Progress HTTP/service contract); the VALUE domain is the breaking change — `subjectId` / `topicId` are canonical `@kpss/curriculum` string keys, and `topicId` is REQUIRED non-null.
 */
export interface StudySessionCompletedV2Payload {
  /**
   * The `progress-api` `study_sessions` row id.
   */
  studySessionId: string;
  /**
   * Owning learner (verified sub).
   */
  userId: string;
  /**
   * Subject the session was logged against — a canonical `@kpss/curriculum` subject key (`progress-api` `study_sessions.subject_id`, `VARCHAR(128) NOT NULL`), e.g. "matematik". NOT a UUID.
   */
  subjectId: string;
  /**
   * Topic the session was logged against — a canonical `@kpss/curriculum` topic key (`progress-api` `study_sessions.topic_id`, `VARCHAR(128) NOT NULL`), e.g. "paragraf". REQUIRED non-null in v2 (v1's nullable UUID was the Core shape). NOT a UUID.
   */
  topicId: string;
}
/**
 * Bounded payload: stable identifiers only (§C9.1). The registration time is the envelope `occurredAt`.
 */
export interface AccountRegisteredPayload {
  /**
   * The Supabase Auth `sub` of the newly-registered identity. Plain UUID value; not a foreign key. This event does not give Account Lifecycle any authority over the identity record (§FTA6 / §FTA7).
   */
  userId: string;
}
/**
 * Bounded payload (§C9.1): sufficient for a downstream local account-standing security projection to update WITHOUT a synchronous Account Lifecycle lookup (§FTA6). Carries only canonical standing semantics. `standing` is the account's state AFTER this transition (a projection sets its local state to exactly this value); `change` is the canonical §FTA6 discriminator for which transition occurred. `change` and `standing` are not cross-validated by this contract — the concrete transition matrix is an Account Lifecycle domain rule W2-A does not lock (§M12.4).
 */
export interface AccountStatusChangedPayload {
  /**
   * The Supabase Auth `sub` whose account standing changed. Plain UUID value; not a foreign key.
   */
  userId: string;
  standing: AccountStandingState;
  change: AccountStatusChange;
}
/**
 * Bounded payload: stable identifiers only (§C9.1). The request-acceptance time is the envelope `occurredAt`. Deliberately minimal: no field asserts that data was deleted, that the identity was removed, or that the workflow completed — the account is in `pending_deletion`, and only that.
 */
export interface AccountDeletionRequestedPayload {
  /**
   * The Supabase Auth `sub` whose deletion was requested and which is now in `pending_deletion`. Plain UUID value; not a foreign key.
   */
  userId: string;
}
/**
 * Bounded payload: stable identifiers + the restored standing only (§C9.1). The cancellation time is the envelope `occurredAt`. No profile data, no credentials, no actor identity.
 */
export interface AccountDeletionCancelledPayload {
  /**
   * The Supabase Auth `sub` whose deletion request was cancelled. Plain UUID value; not a foreign key.
   */
  userId: string;
  restoredStanding: AccountStandingState1;
}
/**
 * Bounded payload (§C9.1): sufficient for a downstream security projection to update WITHOUT a synchronous Account Lifecycle lookup. `restriction` + `change` name the one change; `restrictions` is the COMPLETE set of restrictions in force AFTER it (a projection sets its local set to exactly this value).
 */
export interface AccountRestrictionsChangedPayload {
  /**
   * The Supabase Auth `sub` whose restrictions changed. Plain UUID value; not a foreign key.
   */
  userId: string;
  restriction: AccountRestriction;
  change: AccountRestrictionChange;
  /**
   * Every restriction in force after this change, in the canonical order of the AccountRestriction enum (empty when none).
   */
  restrictions: AccountRestriction[];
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
 * The command result: the account's `standing` after the request is accepted (expected to be `pending_deletion`), echoed for read-your-writes (§R6). Accepting the request does NOT mean any data was deleted or that the deletion workflow finished.
 */
export interface RequestAccountDeletionResponse {
  /**
   * The authenticated principal's Supabase Auth `sub`, echoed by the server. Plain UUID value; not a foreign key.
   */
  userId: string;
  standing: AccountStandingState;
}
/**
 * The account to suspend. Carries no credential, no admin-role string, and no Supabase-specific storage detail — only the target identity.
 */
export interface SuspendAccountRequest {
  /**
   * The target account's Supabase Auth `sub`. Plain UUID value; not a foreign key. Whether the caller may act on this account is decided by the Account Lifecycle context against a scoped staff capability (§SEC13 / §FTA6), not by trusting this field.
   */
  userId: string;
}
/**
 * The command result: the target account's `standing` after suspension (expected to be `suspended`), echoed for read-your-writes (§R6).
 */
export interface SuspendAccountResponse {
  /**
   * The target account's Supabase Auth `sub`, echoed by the server.
   */
  userId: string;
  standing: AccountStandingState;
}
/**
 * The account to reactivate. Carries no credential, no admin-role string, and no Supabase-specific storage detail — only the target identity.
 */
export interface ReactivateAccountRequest {
  /**
   * The target account's Supabase Auth `sub`. Plain UUID value; not a foreign key. Whether the caller may act on this account is decided by the Account Lifecycle context against a scoped staff capability (§SEC13 / §FTA6), not by trusting this field.
   */
  userId: string;
}
/**
 * The command result: the target account's `standing` after reactivation (expected to be `active`), echoed for read-your-writes (§R6).
 */
export interface ReactivateAccountResponse {
  /**
   * The target account's Supabase Auth `sub`, echoed by the server.
   */
  userId: string;
  standing: AccountStandingState;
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
/**
 * The ExamVersion to publish. `id` is supplied by the caller (deterministic-ID generation for a migration run, or freshly generated for a manually-authored version) rather than assigned by the command, so a migration slice can reproduce the same identity across restartable backfill attempts.
 */
export interface PublishExamVersionRequest {
  /**
   * The ExamVersion identity to publish under. Publication must fail if this ID already exists (immutability — no republish).
   */
  id: string;
  /**
   * The existing ExamDefinition this version belongs to.
   */
  examDefinitionId: string;
  /**
   * The section layout to publish, ordered by `order`.
   *
   * @minItems 1
   */
  sections: [ExamVersionSection, ...ExamVersionSection[]];
}
/**
 * One section of an ExamVersion's layout — the exam-version-owned data legacy `subjects` rows currently carry (§M13.1: `exam_question_count`, `category`, `sortOrder` all relocate here, never to Curriculum Registry).
 */
export interface ExamVersionSection {
  /**
   * Cross-context reference to a `CurriculumSubject.id` (see curriculum.v1.json). ID-only — never a database foreign key; Exam Catalog and Curriculum Registry never share a schema or a direct DB relationship (§M13 datastore ownership).
   */
  curriculumSubjectId: string;
  /**
   * Relocated from legacy `subjects.exam_question_count` (§M13.1). Exam-version-scoped, not a Curriculum Registry fact.
   */
  questionCount: number;
  /**
   * Relocated from legacy `subjects.category` (§M13.1: 'category is exam-version data'). A free-form label (e.g. the current KPSS values "gy"/"gk" are exam-version data for the KPSS ExamVersion specifically, not a platform-wide enum a different exam family must also use).
   */
  categoryGroup: string;
  /**
   * Relocated from legacy `subjects.sortOrder` (§M13.1), scoped to this ExamVersion's section layout.
   */
  order: number;
}
/**
 * The published ExamVersion, echoed in full for read-your-writes (§R6).
 */
export interface PublishExamVersionResponse {
  examVersion: ExamVersion;
}
/**
 * A published, immutable exam version (§M13: 'immutable publish: ... ExamVersion pinned'). No draft state is represented — existence of an ExamVersion value means it is published. `Preparation` (see preparation.v1.json) pins one ExamVersion by ID for its lifetime.
 */
export interface ExamVersion {
  /**
   * Version-scoped identity. Immutable once published; a new revision is a new ExamVersion, never a mutation of this one.
   */
  id: string;
  /**
   * Reference to the owning `ExamDefinition.id`. Same bounded context (Exam Catalog); may become a real foreign key in a later persistence slice, but this contract represents it as a plain ID.
   */
  examDefinitionId: string;
  /**
   * When this version was published. Set once; never updated (immutability invariant).
   */
  publishedAt: string;
  /**
   * The exam's section layout for this version, ordered by `order`. Every section must reference a real CurriculumSubject by ID.
   *
   * @minItems 1
   */
  sections: [ExamVersionSection, ...ExamVersionSection[]];
}
/**
 * The CurriculumVersion to publish. `id` is caller-supplied (deterministic per §M13.2 for a migration run) so a restartable backfill can reproduce the same identity.
 */
export interface PublishCurriculumVersionRequest {
  /**
   * The CurriculumVersion identity to publish under. Publication must fail if this ID already exists (immutability — no republish).
   */
  id: string;
  /**
   * The subject/topic tree to publish, ordered by `order`.
   *
   * @minItems 1
   */
  subjects: [CurriculumSubject, ...CurriculumSubject[]];
}
/**
 * One subject within a CurriculumVersion. Carries no question-count or category field — those are ExamVersion data (§M13.1); this type is exam-family-neutral curriculum structure only.
 */
export interface CurriculumSubject {
  /**
   * Deterministic `curriculum_subject_id` (§M13.2).
   */
  id: string;
  /**
   * The legacy `subjects.id` this record maps from, if any (§M13.2 `legacy_subject_id -> curriculum_subject_id`). `null` for a subject with no legacy counterpart.
   */
  legacySubjectId: string | null;
  /**
   * Preserved verbatim from the legacy `subjects.name` at migration, or set directly for a post-migration subject.
   */
  name: string;
  /**
   * Preserved verbatim from legacy `subjects.sortOrder` at migration (§M13.2).
   */
  order: number;
  /**
   * This subject's topics, ordered by `order`. May be empty for a newly-created subject with no topics yet.
   */
  topics: CurriculumTopic[];
}
/**
 * One topic within a CurriculumSubject, at a specific CurriculumVersion. Immutable once its parent CurriculumVersion is published.
 */
export interface CurriculumTopic {
  /**
   * Deterministic `curriculum_topic_id` (§M13.2). Stable across re-generation of the same source data.
   */
  id: string;
  /**
   * The legacy `subjects.id` this topic's parent maps from, if any (compatibility-window mapping, §M13.2). `null` for a topic with no legacy counterpart.
   */
  legacySubjectId: string | null;
  /**
   * The legacy `topics.id` this record maps from, if any (§M13.2 `legacy_topic_id -> curriculum_topic_id`). `null` for a topic with no legacy counterpart.
   */
  legacyTopicId: string | null;
  /**
   * Preserved verbatim from the legacy `topics.name` at migration (§M13.2 'no loss of ordering or mappings'), or set directly for a post-migration topic.
   */
  name: string;
  /**
   * Preserved verbatim from legacy `topics.sortOrder` at migration (§M13.2), scoped within its parent CurriculumSubject.
   */
  order: number;
}
/**
 * The published CurriculumVersion, echoed in full for read-your-writes (§R6).
 */
export interface PublishCurriculumVersionResponse {
  curriculumVersion: CurriculumVersion;
}
/**
 * A published, immutable curriculum version (§M13: 'immutable publish: CurriculumVersion v1'). No draft state is represented — existence of a CurriculumVersion value means it is published.
 */
export interface CurriculumVersion {
  /**
   * Deterministic `curriculum_version_id` (§M13.2). Immutable once published; a new revision is a new CurriculumVersion.
   */
  id: string;
  /**
   * When this version was published. Set once; never updated.
   */
  publishedAt: string;
  /**
   * This version's subject tree, ordered by `order`.
   *
   * @minItems 1
   */
  subjects: [CurriculumSubject, ...CurriculumSubject[]];
}
/**
 * The Preparation to create. `id` is caller-supplied so a `migration_baseline` backfill can reproduce the deterministic identity described in §M13.4 across restarts; a `user_created` Preparation supplies a freshly generated ID.
 */
export interface CreatePreparationRequest {
  /**
   * The Preparation identity to create. Creation must fail if this ID already exists.
   */
  id: string;
  /**
   * The owning learner's Supabase Auth `sub`.
   */
  userId: string;
  /**
   * The ExamVersion to pin. Must reference an already-published ExamVersion.
   */
  examVersionId: string;
  /**
   * The CurriculumVersion to pin. Must reference an already-published CurriculumVersion.
   */
  curriculumVersionId: string;
  origin: PreparationOrigin;
}
/**
 * The created Preparation, echoed in full for read-your-writes (§R6).
 */
export interface CreatePreparationResponse {
  preparation: Preparation;
}
/**
 * A learner's scoped exam preparation, pinned to one immutable ExamVersion and one immutable CurriculumVersion for its lifetime (§M13.4 'pin ExamVersion(KPSS current) + CurriculumVersion(v1)'). A user may own many Preparation values; this type carries no field that would make 'exactly one per user' a schema-level invariant.
 */
export interface Preparation {
  /**
   * `preparationId`. For a `migration_baseline` Preparation this is deterministic per (userId, examDefinition, curriculumVersion) (§M13.4); for a `user_created` Preparation it is freshly generated.
   */
  id: string;
  /**
   * The owning learner's Supabase Auth `sub`. Plain UUID value; not a foreign key. Supabase Auth remains the sole identity authority — this field does not transfer or imply any identity ownership.
   */
  userId: string;
  /**
   * Cross-context reference to the pinned `ExamVersion.id` (see exam-catalog.v1.json). ID-only; immutable for this Preparation's lifetime.
   */
  examVersionId: string;
  /**
   * Cross-context reference to the pinned `CurriculumVersion.id` (see curriculum.v1.json). ID-only; immutable for this Preparation's lifetime.
   */
  curriculumVersionId: string;
  origin: PreparationOrigin;
  /**
   * When this Preparation was created. For `migration_baseline`, the migration run time, not a fabricated historical date (§M13.4 'no fabrication').
   */
  createdAt: string;
}
/**
 * The ExamVersion to fetch.
 */
export interface GetExamVersionRequest {
  /**
   * The ExamVersion identity.
   */
  id: string;
}
/**
 * The requested ExamVersion.
 */
export interface GetExamVersionResponse {
  examVersion: ExamVersion;
}
/**
 * The CurriculumVersion to fetch.
 */
export interface GetCurriculumVersionRequest {
  /**
   * The CurriculumVersion identity.
   */
  id: string;
}
/**
 * The requested CurriculumVersion.
 */
export interface GetCurriculumVersionResponse {
  curriculumVersion: CurriculumVersion;
}
/**
 * The Preparation to fetch.
 */
export interface GetPreparationRequest {
  /**
   * The Preparation identity.
   */
  id: string;
}
/**
 * The requested Preparation.
 */
export interface GetPreparationResponse {
  preparation: Preparation;
}
/**
 * The caller's selected Preparation, in the one accepted canonical Preparation representation (shared/preparation.v1.json) — its pinned `examVersionId` / `curriculumVersionId` travel with it. A caller with no resolvable selected Preparation does NOT receive a success: the query fails closed with GetSelectedPreparationFailureCode.
 */
export interface GetSelectedPreparationResponse {
  preparation: Preparation;
}
/**
 * The learner whose migrated baseline Preparation is requested. `userId` is accepted ONLY from an authenticated, allowlisted internal workload (never from a browser, an end-user token or a forwarded identity header). No other field selects or filters the answer: a consumer cannot ask for 'the selected', 'the newest' or a specific Preparation through this query.
 */
export interface GetMigratedBaselinePreparationRequest {
  /**
   * The learner (the canonical Supabase Auth `sub`) the migrated baseline belongs to. Strict UUID.
   */
  userId: string;
}
/**
 * The identity and provenance of the learner's migrated baseline Preparation — nothing else. It deliberately carries no full Preparation, no selected pointer, no ExamVersion/CurriculumVersion pins, no timestamps and no migration metadata: the consumer needs the attribution key and proof that it is the baseline, no more. A consumer that later needs pins reads them through an owner contract, not from this response.
 */
export interface GetMigratedBaselinePreparationResponse {
  /**
   * The learner this answer belongs to (echo of the request) — lets a consumer assert it never mixed two answers up.
   */
  userId: string;
  /**
   * The persisted `preparationId` of the learner's migrated baseline Preparation, exactly as the Preparation owner holds it. A consumer MUST treat it as an opaque identifier and MUST NOT recompute or validate it by re-deriving it.
   */
  preparationId: string;
  origin: MigratedBaselinePreparationOrigin;
}
/**
 * The learner whose materialization eligibility is requested. `userId` is accepted ONLY from an authenticated, allowlisted internal workload (never from a browser, an end-user token or a forwarded identity header). No other field selects, filters or widens the answer.
 */
export interface GetMaterializationEligibilityRequest {
  /**
   * The learner (the canonical Supabase Auth `sub`) whose Account Lifecycle standing decides the answer. Strict UUID.
   */
  userId: string;
}
/**
 * The one positive fact: this learner MAY be materialized. It is returned ONLY when the owner's policy classifies the learner's authoritative standing as materializable; every other situation is a typed failure, never `eligible: false`. It deliberately carries no standing, no statusVersion, no timestamps and no metadata.
 */
export interface GetMaterializationEligibilityResponse {
  /**
   * The learner this answer belongs to (echo of the request) — lets a consumer assert it never mixed two answers up.
   */
  userId: string;
  /**
   * Always `true` in a successful response: a learner that may not be materialized (or whose eligibility is not established) is reported by a typed failure, so a consumer MUST treat any other value, or its absence, as an invalid response and MUST NOT materialize.
   */
  eligible: true;
}
/**
 * Bounded payload: stable identifiers only (§C9.1). The publication time is the envelope `occurredAt`.
 */
export interface ExamVersionPublishedPayload {
  /**
   * The newly-published ExamVersion's identity.
   */
  examVersionId: string;
  /**
   * The owning ExamDefinition's identity.
   */
  examDefinitionId: string;
}
/**
 * Bounded payload: stable identifiers only (§C9.1). The publication time is the envelope `occurredAt`.
 */
export interface CurriculumVersionPublishedPayload {
  /**
   * The newly-published CurriculumVersion's identity.
   */
  curriculumVersionId: string;
}
/**
 * Bounded payload: stable identifiers only (§C9.1). The creation time is the envelope `occurredAt`.
 */
export interface PreparationCreatedPayload {
  /**
   * The newly-created Preparation's identity.
   */
  preparationId: string;
  /**
   * The owning learner's Supabase Auth `sub`.
   */
  userId: string;
  /**
   * The pinned ExamVersion's identity.
   */
  examVersionId: string;
  /**
   * The pinned CurriculumVersion's identity.
   */
  curriculumVersionId: string;
}
/**
 * The COMPLETE projection-relevant authoritative state of ONE study session AFTER a committed mutation, plus its removal flag. `deleted=false`: the session exists and has exactly this state. `deleted=true`: the session no longer exists and the state fields carry the session's LAST authoritative projection-relevant state immediately before the removal (so a consumer needs no prior state to apply it). The field set is exactly the one a `progress.getStudySessionSnapshot` item carries. Deliberately NOT carried: the planner task link, the free-text source, the creation timestamp, any other column and any Preparation data.
 */
export interface StudySessionChangedPayload {
  /**
   * Owning learner (verified sub). Equals the envelope `aggregateId`; never changes for a given `studySessionId`.
   */
  userId: string;
  /**
   * The `progress-api` `study_sessions` row id.
   */
  studySessionId: string;
  /**
   * `true` when the mutation removed the session; the remaining fields then carry its last state.
   */
  deleted: boolean;
  /**
   * The study date of the session (`study_sessions.date`) — the date the learner studied, which may be back-dated; NOT the time the row was written.
   */
  date: string;
  subjectId: StudySessionChangedCurriculumKey;
  topicId: StudySessionChangedCurriculumKey1;
  /**
   * Total questions in the session (`study_sessions.question_count`, SMALLINT). Always equals correct + wrong + blank.
   */
  questionCount: number;
  /**
   * Correct answers (`study_sessions.correct`).
   */
  correct: number;
  /**
   * Wrong answers (`study_sessions.wrong`).
   */
  wrong: number;
  /**
   * Blank answers (`study_sessions.blank`).
   */
  blank: number;
  /**
   * Study duration in minutes (`study_sessions.duration_min`, SMALLINT nullable). `null` only when the authoritative row has no duration.
   */
  durationMin: number | null;
}
/**
 * The learner whose source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR. Pagination is keyset (stable ascending `studySessionId`), never offset.
 */
export interface GetStudySessionSnapshotRequest {
  /**
   * The learner whose study sessions are snapshotted (the stream key). Strict UUID.
   */
  userId: string;
  /**
   * Opaque continuation cursor returned as `nextCursor` by the previous page for the SAME learner. Omit for the first page. Callers must not parse or construct it.
   */
  cursor?: string;
  /**
   * Maximum items in this page. The 1–200 bound reuses the existing accepted `GET /v1/study-sessions` page bound; when omitted the maximum (200) applies.
   */
  limit?: number;
}
/**
 * One page of the learner's authoritative study sessions in ascending `studySessionId` order, with the stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
 */
export interface GetStudySessionSnapshotResponse {
  /**
   * The learner this page belongs to (echo of the request).
   */
  userId: string;
  /**
   * The source watermark W: the learner's study-session stream sequence observed in the same REPEATABLE READ transaction as the page rows. 0 means the stream has not started for this learner (the page rows are the pre-stream authoritative baseline). The tail to attach is every `study.session.changed` event with `aggregateVersion` > W.
   */
  streamSequence: number;
  /**
   * The study sessions of this page, ascending `studySessionId`. Empty for a learner with no sessions.
   */
  items: StudySessionSnapshotItem[];
  /**
   * Opaque cursor for the next page, or `null` on the final page.
   */
  nextCursor: string | null;
}
/**
 * The projection-relevant authoritative state of one existing study session — exactly the non-deleted `study.session.changed` payload state field set (`studySessionId`, `date`, `subjectId`, `topicId`, `questionCount`, `correct`, `wrong`, `blank`, `durationMin`) without the event-only `userId` / `deleted` fields. No task link, no free-text source, no preparation id.
 */
export interface StudySessionSnapshotItem {
  /**
   * The `progress-api` `study_sessions` row id.
   */
  studySessionId: string;
  /**
   * The study date of the session (`study_sessions.date`).
   */
  date: string;
  subjectId: StudySessionChangedCurriculumKey2;
  topicId: StudySessionChangedCurriculumKey3;
  /**
   * Total questions (= correct + wrong + blank).
   */
  questionCount: number;
  /**
   * Correct answers.
   */
  correct: number;
  /**
   * Wrong answers.
   */
  wrong: number;
  /**
   * Blank answers.
   */
  blank: number;
  /**
   * Study duration in minutes, or `null` when the authoritative row has none.
   */
  durationMin: number | null;
}
/**
 * The COMPLETE projection-relevant authoritative state of ONE program day of a learner AFTER a committed write: the day fields plus ALL of its tasks. It is the `planner.day.changed` payload and, unchanged, one `planner.getDaySnapshot` day. CLOSED (`additionalProperties: false`): deliberately NOT carried — the day `note`, `edited_at`, `edit_note`, `closed_at` (only the derived `closed` flag), `created_at`, `updated_at`, any other column and any Preparation data.
 */
export interface PlannerDayState {
  /**
   * Owning learner (`program_days.user_id`). Equals the envelope `aggregateId`; never changes for a given `programDayId`.
   */
  userId: string;
  /**
   * The `planner-api` `program_days` row id.
   */
  programDayId: string;
  /**
   * The calendar date of the program day (`program_days.date`); unique per learner.
   */
  date: string;
  /**
   * The program day number (`program_days.day_number`, CHECK BETWEEN 1 AND 82).
   */
  dayNumber: number;
  phase: PlannerPhase;
  /**
   * `program_days.is_buffer`.
   */
  isBuffer: boolean;
  /**
   * `program_days.is_rest_day`.
   */
  isRestDay: boolean;
  /**
   * `program_days.is_exam_day`.
   */
  isExamDay: boolean;
  /**
   * `true` iff the day is sealed (`program_days.closed_at IS NOT NULL`). The seal timestamp itself is not carried.
   */
  closed: boolean;
  /**
   * ALL tasks of this day (an empty array when the day has none), ordered by `sortOrder` ascending, then `taskId` ascending. At most 100.
   *
   * @maxItems 100
   */
  tasks: PlannerTaskState[];
}
/**
 * The projection-relevant authoritative state of ONE task of a program day. CLOSED (`additionalProperties: false`): deliberately NOT carried — `cancel_note`, `carried_from_task_id` (only the derived `carried` flag), `carry_count`, `completed_at`, `created_at`, `updated_at`, the owning user / day ids (the enclosing day carries them) and any other column.
 */
export interface PlannerTaskState {
  /**
   * The `planner-api` `tasks` row id.
   */
  taskId: string;
  type: PlannerTaskType;
  status: PlannerTaskStatus;
  /**
   * The task title (`tasks.title`), 1–200 characters (Unicode code points) — the ONLY free text this contract carries. The Planner refuses a NEW longer (or empty) title with a 400 at every entry point (append, import) before any write (W4-L D1); a title stored before this contract existed is truncated to its first 200 code points on the wire (the owner's row is unchanged; W4-L D5).
   */
  title: string;
  /**
   * Canonical `@kpss/curriculum` subject key (`tasks.subject_key`), or `null` when the task has no subject. Curriculum membership is enforced by the planner DDL / application; this contract fixes only the bounded wire shape.
   */
  subjectKey: string | null;
  /**
   * Canonical `@kpss/curriculum` topic key (`tasks.topic_key`), or `null` when the task has no topic.
   */
  topicKey: string | null;
  /**
   * Target question count (`tasks.target_questions`, SMALLINT nullable, CHECK >= 0), or `null`.
   */
  targetQuestions: number | null;
  /**
   * `true` iff the task was carried over from an earlier day (`tasks.carried_from_task_id IS NOT NULL`). The source task id is not carried.
   */
  carried: boolean;
  /**
   * Display order within the day (`tasks.sort_order`, SMALLINT).
   */
  sortOrder: number;
}
/**
 * The learner whose planner source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
 */
export interface GetPlannerDaySnapshotRequest {
  /**
   * The learner whose planner days are snapshotted (the stream key). Strict UUID.
   */
  userId: string;
  /**
   * Opaque continuation cursor returned as `nextCursor` by the previous page for the SAME learner. Omit for the first page. Callers must not parse or construct it.
   */
  cursor?: string;
  /**
   * Maximum program days in this page (each with all of its tasks). 1–100; when omitted the maximum (100) applies.
   */
  limit?: number;
}
/**
 * One page of the learner's authoritative program days in ascending `date` order, each with all of its tasks, with the stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
 */
export interface GetPlannerDaySnapshotResponse {
  /**
   * The learner this page belongs to (echo of the request).
   */
  userId: string;
  /**
   * The source watermark W: the learner's planner stream sequence observed in the same REPEATABLE READ transaction as the page rows. 0 means the stream has not started for this learner (the page rows are the pre-stream authoritative baseline). The tail to attach is every `planner.day.changed` event with `aggregateVersion` > W.
   */
  streamSequence: number;
  /**
   * The program days of this page, ascending `date`, each exactly the `planner.day.changed` payload state (`PlannerDayState`, tasks included). Empty for a learner with no program days.
   *
   * @maxItems 100
   */
  days: PlannerDayState[];
  /**
   * Opaque cursor for the next page, or `null` on the final page.
   */
  nextCursor: string | null;
}
/**
 * The COMPLETE projection-relevant authoritative state of ONE live practice exam of a learner AFTER a committed write: the exam fields plus ALL of its subject results. It is the live `assessment.exam.changed` payload and, unchanged, one `assessment.getExamSnapshot` exam. CLOSED (`additionalProperties: false`): deliberately NOT carried — `name`, `publisher`, `note` (free text stays with the owner), `duration_min`, `updated_at`, topic results, any other column and any Preparation data.
 */
export interface AssessmentExamLiveState {
  /**
   * Owning learner (`exams.user_id`).
   */
  userId: string;
  /**
   * The `exams-api` `exams` row id.
   */
  examId: string;
  /**
   * Always `false` for a live state.
   */
  deleted: false;
  /**
   * The exam date (`exams.date`).
   */
  date: string;
  /**
   * The exam's creation instant (`exams.created_at`), RFC 3339 UTC (`Z`), up to microsecond precision — the ordering tie-breaker after `date`.
   */
  createdAt: string;
  type: AssessmentExamType;
  /**
   * Total question count (`exams.total_questions`, SMALLINT, CHECK > 0).
   */
  totalQuestions: number;
  /**
   * ALL subject results of the exam (possibly empty), ordered by `subjectId` ascending (Unicode code point order), unique by `subjectId`, at most 64 (order and uniqueness: producer guarantees checked by the hand-written predicates).
   *
   * @maxItems 64
   */
  subjectResults: AssessmentExamSubjectResult[];
}
/**
 * The result of ONE subject of a practice exam (`exam_subject_results` row). CLOSED (`additionalProperties: false`): deliberately NOT carried — the row id, the owning user / exam ids (the enclosing exam carries them), `created_at`, `updated_at` and any other column.
 */
export interface AssessmentExamSubjectResult {
  /**
   * The subject identifier (`exam_subject_results.subject_id`, VARCHAR(128)), 1–128 characters (Unicode code points).
   */
  subjectId: string;
  /**
   * Correct answers (`correct`, SMALLINT, CHECK >= 0).
   */
  correct: number;
  /**
   * Wrong answers (`wrong`, SMALLINT, CHECK >= 0).
   */
  wrong: number;
  /**
   * Blank answers (`blank`, SMALLINT, CHECK >= 0).
   */
  blank: number;
  /**
   * The net score (`net`, NUMERIC(5,2)) as a JSON number with at most two decimals, −999.99..999.99. `multipleOf: 0.01` on binary floating point is necessarily checked with a tolerance by schema validators; the hand-written predicate applies the exact rule (the value is the nearest double of a decimal with at most two fraction digits, e.g. `Number("12.25")`).
   */
  net: number;
}
/**
 * The `assessment.exam.changed` payload after the exam was DELETED: only the identity and `deleted: true`. CLOSED (`additionalProperties: false`): a tombstone carries no live field at all.
 */
export interface AssessmentExamTombstone {
  /**
   * Owning learner of the deleted exam.
   */
  userId: string;
  /**
   * The deleted `exams` row id.
   */
  examId: string;
  /**
   * Always `true` for a tombstone.
   */
  deleted: true;
}
export interface AssessmentExamState2 {
  /**
   * Owning learner (`exams.user_id`). Equals the envelope `aggregateId`; never changes for a given `examId`.
   */
  userId: string;
  /**
   * The `exams-api` `exams` row id.
   */
  examId: string;
  /**
   * `false` = the exam's complete live state; `true` = TOMBSTONE (the exam was deleted; only `userId`, `examId` and `deleted` are present).
   */
  deleted: boolean;
  /**
   * Live only. The exam date (`exams.date`).
   */
  date?: string;
  /**
   * Live only. The exam's creation instant (`exams.created_at`) as an RFC 3339 UTC timestamp (`Z`, up to microsecond precision) — the ordering tie-breaker after `date`.
   */
  createdAt?: string;
  type?: AssessmentExamType;
  /**
   * Live only. Total question count (`exams.total_questions`, SMALLINT, CHECK > 0).
   */
  totalQuestions?: number;
  /**
   * Live only. ALL subject results of the exam (an empty array when it has none), ordered by `subjectId` ascending (Unicode code point order — PostgreSQL `COLLATE "C"` on UTF-8), at most one per `subjectId` (the owner's UNIQUE (exam_id, subject_id)). At most 64. The order and uniqueness are producer guarantees JSON Schema cannot express; the hand-written predicates check them.
   *
   * @maxItems 64
   */
  subjectResults?: AssessmentExamSubjectResult[];
}
/**
 * The learner whose exams source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
 */
export interface GetAssessmentExamSnapshotRequest {
  /**
   * The learner whose exams are snapshotted (the stream key). Strict UUID.
   */
  userId: string;
  /**
   * Opaque continuation cursor returned as `nextCursor` by the previous page for the SAME learner. Omit for the first page. Callers must not parse or construct it.
   */
  cursor?: string;
  /**
   * Maximum exams in this page (each with all of its subject results). 1–100; when omitted the maximum (100) applies.
   */
  limit?: number;
}
/**
 * One page of the learner's authoritative live exams in snapshot order (`date` descending, `createdAt` descending, `examId` ascending), each with all of its subject results, with the stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
 */
export interface GetAssessmentExamSnapshotResponse {
  /**
   * The learner this page belongs to (echo of the request).
   */
  userId: string;
  /**
   * The source watermark W: the learner's exams stream sequence observed in the same REPEATABLE READ transaction as the page rows. 0 means the stream has not started for this learner (the page rows are the pre-stream authoritative baseline). The tail to attach is every `assessment.exam.changed` event with `aggregateVersion` > W.
   */
  streamSequence: number;
  /**
   * The live exams of this page in snapshot order, each exactly the live `assessment.exam.changed` payload state (`AssessmentExamLiveState`, `deleted: false`, subject results included). Never a tombstone. Empty for a learner with no exams.
   *
   * @maxItems 100
   */
  exams: AssessmentExamLiveState[];
  /**
   * Opaque cursor for the next page, or `null` on the final page.
   */
  nextCursor: string | null;
}
/**
 * The COMPLETE projection-relevant authoritative state of ONE live spaced-repetition review item of a learner AFTER a committed write. It is the live `review.item.changed` payload and, unchanged, one `progress.getReviewItemSnapshot` item. CLOSED (`additionalProperties: false`): deliberately NOT carried — `created_at`, `updated_at`, the review history (`sr_reviews`), any wrong-answer content, any other column and any Preparation data. Legacy owner values the contract cannot represent are degraded by the producer, never by failing the write: an empty `ref_type` / `status` travels as a placeholder, a negative `lapse_count` as 0, and an item whose `next_review_date` has no `YYYY-MM-DD` form is left out.
 */
export interface ReviewItemLiveState {
  /**
   * Owning learner (`sr_items.user_id`).
   */
  userId: string;
  /**
   * The `progress-api` `sr_items` row id.
   */
  reviewItemId: string;
  /**
   * Always `false` for a live state.
   */
  deleted: false;
  /**
   * What the item tracks (`sr_items.ref_type`, VARCHAR(24)), 1–24 characters (Unicode code points); the owner's string, not a closed enum.
   */
  refType: string;
  /**
   * Canonical `@kpss/curriculum` topic key (`sr_items.topic_id`, VARCHAR(128)), or `null` when the item has no topic.
   */
  topicId: string | null;
  /**
   * The wrong answer the item tracks (`sr_items.wrong_answer_id`, UUID), or `null`.
   */
  wrongAnswerId: string | null;
  currentStep: SrStep;
  /**
   * The date the item is next due (`sr_items.next_review_date`), `YYYY-MM-DD`.
   */
  nextReviewDate: string;
  /**
   * The item status (`sr_items.status`, VARCHAR(24)), 1–24 characters (Unicode code points); the owner's string, not a closed enum.
   */
  status: string;
  /**
   * How often the learner lapsed on the item (`sr_items.lapse_count`, SMALLINT).
   */
  lapseCount: number;
}
/**
 * The `review.item.changed` payload after the review item DISAPPEARED (deleted directly, removed by `ON DELETE CASCADE` from its wrong answer, or replaced by a backup import): only the identity and `deleted: true`. CLOSED (`additionalProperties: false`): a tombstone carries no live field at all.
 */
export interface ReviewItemTombstone {
  /**
   * Owning learner of the removed review item.
   */
  userId: string;
  /**
   * The removed `sr_items` row id.
   */
  reviewItemId: string;
  /**
   * Always `true` for a tombstone.
   */
  deleted: true;
}
export interface ReviewItemState2 {
  /**
   * Owning learner (`sr_items.user_id`). Equals the envelope `aggregateId`; never changes for a given `reviewItemId`.
   */
  userId: string;
  /**
   * The `progress-api` `sr_items` row id.
   */
  reviewItemId: string;
  /**
   * `false` = the item's complete live state; `true` = TOMBSTONE (the item disappeared; only `userId`, `reviewItemId` and `deleted` are present).
   */
  deleted: boolean;
  /**
   * Live only. What the item tracks (`sr_items.ref_type`, VARCHAR(24)), 1–24 characters (Unicode code points). Carried as the owner's string (the current domain is `konu` / `yanlis`), not as a closed enum, so that every stored value is representable.
   */
  refType?: string;
  /**
   * Live only. Canonical `@kpss/curriculum` topic key (`sr_items.topic_id`, VARCHAR(128)), or `null` when the item has no topic.
   */
  topicId?: string | null;
  /**
   * Live only. The wrong answer the item tracks (`sr_items.wrong_answer_id`, UUID), or `null`.
   */
  wrongAnswerId?: string | null;
  currentStep?: SrStep;
  /**
   * Live only. The date the item is next due (`sr_items.next_review_date`), `YYYY-MM-DD`.
   */
  nextReviewDate?: string;
  /**
   * Live only. The item status (`sr_items.status`, VARCHAR(24)), 1–24 characters (Unicode code points). Carried as the owner's string (the current domain is `aktif` / `kalici` / `donduruldu`), not as a closed enum.
   */
  status?: string;
  /**
   * Live only. How often the learner lapsed on the item (`sr_items.lapse_count`, SMALLINT).
   */
  lapseCount?: number;
}
/**
 * The learner whose review-item source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
 */
export interface GetReviewItemSnapshotRequest {
  /**
   * The learner whose review items are snapshotted (the stream key). Strict UUID.
   */
  userId: string;
  /**
   * Opaque continuation cursor returned as `nextCursor` by the previous page for the SAME learner. Omit for the first page. Callers must not parse or construct it.
   */
  cursor?: string;
  /**
   * Maximum review items in this page. 1–200 (the Progress study-session snapshot bound); when omitted the maximum (200) applies.
   */
  limit?: number;
}
/**
 * One page of the learner's authoritative live review items in snapshot order (`nextReviewDate` ascending, then `reviewItemId` ascending), with the review-item stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
 */
export interface GetReviewItemSnapshotResponse {
  /**
   * The learner this page belongs to (echo of the request).
   */
  userId: string;
  /**
   * The source watermark W: the learner's review-item stream sequence observed in the same REPEATABLE READ transaction as the page rows. 0 means the stream has not started for this learner (the page rows are the pre-stream authoritative baseline). The tail to attach is every `review.item.changed` event with `aggregateVersion` > W.
   */
  streamSequence: number;
  /**
   * The live review items of this page in snapshot order, each exactly the live `review.item.changed` payload state (`ReviewItemLiveState`, `deleted: false`). Never a tombstone. Empty for a learner with no review items.
   *
   * @maxItems 200
   */
  reviewItems: ReviewItemLiveState[];
  /**
   * Opaque cursor for the next page, or `null` on the final page.
   */
  nextCursor: string | null;
}
/**
 * The COMPLETE projection-relevant authoritative state of ONE live insight of a learner AFTER a committed write. It is the live `insight.changed` payload and, unchanged, one `analytics.getInsightSnapshot` insight. CLOSED (`additionalProperties: false`): deliberately NOT carried — `rule_key`, `dedupe_key`, `updated_at`, any other column and any Preparation data.
 */
export interface InsightLiveState {
  /**
   * Owning learner (`insights.user_id`).
   */
  userId: string;
  /**
   * The `analytics-api` `insights` row id.
   */
  insightId: string;
  /**
   * Always `false` for a live state.
   */
  deleted: false;
  type: InsightType;
  severity: InsightSeverity;
  status: InsightStatus;
  /**
   * The display title (`insights.title`, TEXT), 1–200 characters (Unicode code points). A stored title longer than 200 code points is truncated to its first 200 on the wire and an empty one is replaced by a placeholder (the owner's row is unchanged).
   */
  title: string;
  /**
   * The display body (`insights.body`, TEXT), 1–2000 characters (Unicode code points). A stored body longer than 2000 code points is truncated to its first 2000 on the wire and an empty one is replaced by a placeholder (the owner's row is unchanged).
   */
  body: string;
  /**
   * Canonical `@kpss/curriculum` subject key (`insights.subject_id`, TEXT), or `null` when the insight has none. A stored key longer than 128 code points is carried as `null` (a truncated key would name a different subject).
   */
  subjectId: string | null;
  /**
   * Canonical `@kpss/curriculum` topic key (`insights.topic_id`, TEXT), or `null` when the insight has none. A stored key longer than 128 code points is carried as `null`.
   */
  topicId: string | null;
  /**
   * The insight's creation instant (`insights.created_at`) as an RFC 3339 UTC timestamp (`Z`, up to microsecond precision) — the snapshot ordering key.
   */
  createdAt: string;
}
/**
 * The `insight.changed` payload after the insight was REMOVED (a backup import replaced the learner's insights and did not write it back): only the identity and `deleted: true`. CLOSED (`additionalProperties: false`): a tombstone carries no live field at all.
 */
export interface InsightTombstone {
  /**
   * Owning learner of the removed insight.
   */
  userId: string;
  /**
   * The removed `insights` row id.
   */
  insightId: string;
  /**
   * Always `true` for a tombstone.
   */
  deleted: true;
}
export interface InsightState2 {
  /**
   * Owning learner (`insights.user_id`). Equals the envelope `aggregateId`; never changes for a given `insightId`.
   */
  userId: string;
  /**
   * The `analytics-api` `insights` row id.
   */
  insightId: string;
  /**
   * `false` = the insight's complete live state; `true` = TOMBSTONE (the insight was removed; only `userId`, `insightId` and `deleted` are present).
   */
  deleted: boolean;
  type?: InsightType1;
  severity?: InsightSeverity1;
  status?: InsightStatus1;
  /**
   * Live only. The display title (`insights.title`, TEXT), 1–200 characters (Unicode code points). A stored title longer than 200 code points is truncated to its first 200 on the wire and an empty one is replaced by a placeholder (the owner's row is unchanged).
   */
  title?: string;
  /**
   * Live only. The display body (`insights.body`, TEXT), 1–2000 characters (Unicode code points). A stored body longer than 2000 code points is truncated to its first 2000 on the wire and an empty one is replaced by a placeholder (the owner's row is unchanged).
   */
  body?: string;
  /**
   * Live only. Canonical `@kpss/curriculum` subject key (`insights.subject_id`, TEXT), or `null` when the insight has none. A stored key longer than 128 code points is carried as `null` (a truncated key would name a different subject).
   */
  subjectId?: string | null;
  /**
   * Live only. Canonical `@kpss/curriculum` topic key (`insights.topic_id`, TEXT), or `null` when the insight has none. A stored key longer than 128 code points is carried as `null`.
   */
  topicId?: string | null;
  /**
   * Live only. The insight's creation instant (`insights.created_at`) as an RFC 3339 UTC timestamp (`Z`, up to microsecond precision) — the snapshot ordering key.
   */
  createdAt?: string;
}
/**
 * The learner whose insight source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
 */
export interface GetInsightSnapshotRequest {
  /**
   * The learner whose insights are snapshotted (the stream key). Strict UUID.
   */
  userId: string;
  /**
   * Opaque continuation cursor returned as `nextCursor` by the previous page for the SAME learner. Omit for the first page. Callers must not parse or construct it.
   */
  cursor?: string;
  /**
   * Maximum insights in this page. 1–100 (an insight carries up to 2200 code points of display text); when omitted the maximum (100) applies.
   */
  limit?: number;
}
/**
 * One page of the learner's authoritative insights (all statuses) in snapshot order (`createdAt` descending, then `insightId` ascending), with the insight stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
 */
export interface GetInsightSnapshotResponse {
  /**
   * The learner this page belongs to (echo of the request).
   */
  userId: string;
  /**
   * The source watermark W: the learner's insight stream sequence observed in the same REPEATABLE READ transaction as the page rows. 0 means the stream has not started for this learner (the page rows are the pre-stream authoritative baseline). The tail to attach is every `insight.changed` event with `aggregateVersion` > W.
   */
  streamSequence: number;
  /**
   * The insights of this page in snapshot order, each exactly a live `insight.changed` payload state (`InsightLiveState`, `deleted: false`) — a snapshot never carries a tombstone (a removed insight is simply absent). Empty for a learner with no insights.
   *
   * @maxItems 100
   */
  insights: InsightLiveState[];
  /**
   * Opaque cursor for the next page, or `null` on the final page.
   */
  nextCursor: string | null;
}
/**
 * The learner whose home read model is requested. `userId` is accepted only from an authenticated internal service caller (the BFF, after it authenticated the session). The Preparation is NOT a request field: read-api resolves the learner's selected Preparation itself (§R5.2) — a caller can never point the read at another Preparation.
 */
export interface GetLearnerHomeRequest {
  /**
   * The learner. Strict UUID.
   */
  userId: string;
}
/**
 * The learner's home read model for ONE Preparation (§R5.2 — never an aggregate across Preparations) with its freshness metadata (§R7): the projection version, the composition instant, the TRT calendar date the tiles were computed for, and per source the applied watermark and stream state.
 */
export interface GetLearnerHomeResponse {
  /**
   * The learner (echo of the request).
   */
  userId: string;
  /**
   * The Preparation the tiles are scoped to (the learner's selected — today migrated-baseline — Preparation, resolved by read-api, §R5.2), or `null` while it is not yet resolved; then EVERY tile is `warming` (a predicate-level rule JSON Schema does not express).
   */
  preparationId: string | null;
  /**
   * The LearnerHome projection version the tiles were read from (the `projection_version` of the L4 rows and checkpoints; a rebuild writes version + 1 beside it, §R10).
   */
  projectionVersion: number;
  /**
   * The instant read-api composed this response, as an RFC 3339 UTC timestamp (`Z`, up to microsecond precision).
   */
  asOf: string;
  /**
   * The Europe/Istanbul calendar date the tiles were computed for (`today` of the dashboard formulas: today's tasks, the week window `today-7 .. today-1`, due items `nextReviewDate <= today`, program start).
   */
  today: string;
  /**
   * EXACTLY one freshness entry per LearnerHome source (every `LearnerHomeSourceName` once, in that enum's order) — §R7 per-source watermark / sequence.
   *
   * @minItems 5
   * @maxItems 5
   */
  sources: [
    LearnerHomeSourceFreshness,
    LearnerHomeSourceFreshness,
    LearnerHomeSourceFreshness,
    LearnerHomeSourceFreshness,
    LearnerHomeSourceFreshness,
  ];
  tiles: LearnerHomeTiles;
}
/**
 * The freshness of one source for this learner (§R7).
 */
export interface LearnerHomeSourceFreshness {
  source: LearnerHomeSourceName;
  /**
   * The learner's last applied stream sequence of this source (`projection_checkpoints.last_applied_sequence`); 0 when nothing has been applied. The causal read-your-writes check (W4-R, §R6) compares it with a session's write high-water.
   */
  watermark: number;
  streamState: LearnerHomeStreamState;
}
/**
 * The dashboard tiles.
 */
export interface LearnerHomeTiles {
  todayTasks: LearnerHomeTodayTasksTile;
  programStart: LearnerHomeProgramStartTile;
  weekSummary: LearnerHomeWeekSummaryTile;
  atRiskTopics: LearnerHomeAtRiskTopicsTile;
  reviewQueueCount: LearnerHomeReviewQueueCountTile;
  examTrend: LearnerHomeExamTrendTile;
  activeInsight: LearnerHomeActiveInsightTile;
  disciplineScore: LearnerHomeDisciplineScoreTile;
  streak: LearnerHomeStreakTile;
}
/**
 * The `ready` branch of every tile: `status` is `ready` and `value` is present (its shape is the enclosing tile's `value`).
 */
export interface LearnerHomeReadyTile {
  /**
   * Always `ready`.
   */
  status: 'ready';
  /**
   * The tile value (constrained by the enclosing tile).
   */
  value: unknown;
}
/**
 * The `warming` branch of every tile: `status` is `warming` and there is NO `value` (never a guess).
 */
export interface LearnerHomeWarmingTile {
  /**
   * Always `warming`.
   */
  status: 'warming';
}
/**
 * One task of today's program day (dashboard `DashboardTask`).
 */
export interface LearnerHomeTask {
  /**
   * The Planner task id.
   */
  id: string;
  /**
   * The task title, 1–200 characters (Unicode code points; the `planner.day.changed` bound).
   */
  title: string;
  type: PlannerTaskType1;
  status: PlannerTaskStatus1;
}
/**
 * The program has not started yet: its first day lies `startsInDays` (>= 1) days after `today` (dashboard `ProgramStartInfo`).
 */
export interface LearnerHomeProgramStart {
  /**
   * Whole calendar days from `today` to `startDate`.
   */
  startsInDays: number;
  /**
   * The date of the program's first day.
   */
  startDate: string;
}
/**
 * The week window `today-7 .. today-1` (dashboard `WeekSummary`): task totals and questions target from the planner days of the window, questions answered from the study sessions of the window. `reviewsDone` / `reviewsDue` mirror the canonical daily formula, which derives both as 0.
 */
export interface LearnerHomeWeekSummary {
  /**
   * Completed tasks in the window.
   */
  tasksCompleted: number;
  /**
   * Planned tasks in the window.
   */
  tasksTotal: number;
  /**
   * Carried tasks in the window.
   */
  tasksCarried: number;
  /**
   * Questions answered in the window.
   */
  questionsActual: number;
  /**
   * Questions target of the window.
   */
  questionsTarget: number;
  /**
   * Always 0 today (the canonical daily formula).
   */
  reviewsDone: number;
  /**
   * Always 0 today (the canonical daily formula).
   */
  reviewsDue: number;
}
/**
 * One due review item of the 'forgetting risk' tile. The display label is NOT carried: the BFF renders it from `topicId` with the static curriculum catalog exactly as the fan-out does (`<subject> · <topic>`, or a generic label when the key is unknown or null).
 */
export interface LearnerHomeAtRiskTopic {
  /**
   * The review item id.
   */
  id: string;
  /**
   * The canonical `@kpss/curriculum` topic key of the item, or `null`.
   */
  topicId: string | null;
}
/**
 * The total net of the latest exam and of the one before it (dashboard `ExamTrend`; newest first by exam date, then creation instant).
 */
export interface LearnerHomeExamTrend {
  /**
   * Total net of the latest exam (the sum of its subject nets, rounded to two decimals).
   */
  latestNet: number;
  /**
   * Total net of the previous exam, or `null` when there is only one exam.
   */
  previousNet: number | null;
}
/**
 * The insight strip: the first `aktif` insight by severity (kritik > uyari > bilgi), then most recent (dashboard `ActiveInsight`).
 */
export interface LearnerHomeActiveInsight {
  /**
   * The insight id.
   */
  id: string;
  /**
   * The display title (the `insight.changed` bound).
   */
  title: string;
  /**
   * The display body (the `insight.changed` bound).
   */
  body: string;
  severity: InsightSeverity2;
}
/**
 * The page position and size. Nothing names a learner: the query enumerates; it never answers for one specific user.
 */
export interface GetLegacyLearnerStateEvidenceRequest {
  /**
   * Return learners strictly after this `userId` (PostgreSQL uuid order). Omit for the first page; otherwise pass the previous page's `nextAfterUserId`. Strict UUID.
   */
  afterUserId?: string;
  /**
   * Maximum learners in this page. 1–500; when omitted the maximum (500) applies.
   */
  limit?: number;
}
/**
 * One page of learner-state evidence from ONE owner.
 */
export interface GetLegacyLearnerStateEvidenceResponse {
  owner: LegacyLearnerStateOwner;
  /**
   * The learners of this page, strictly ascending by `userId` (PostgreSQL uuid order), each at most once. Empty when the owner holds no learner after the cursor.
   *
   * @maxItems 500
   */
  learners: LegacyLearnerStateEvidence[];
  /**
   * The cursor of the next page: the last `userId` of this page when the page is FULL (`learners.length == limit`), `null` when the owner is exhausted. A consumer may also treat an empty page as exhausted.
   */
  nextAfterUserId: string | null;
}
/**
 * One learner and the labels of the owner's datasets that hold at least one of that learner's rows. Nothing else — no row, no count, no timestamp.
 */
export interface LegacyLearnerStateEvidence {
  /**
   * The learner (the canonical Supabase Auth `sub`), exactly as the owner stores `user_id`.
   */
  userId: string;
  /**
   * Non-empty (a learner without evidence is never listed), duplicate-free, in the canonical `LegacyLearnerStateDataset` enum order, and only labels that belong to the responding `owner`.
   *
   * @minItems 1
   */
  datasets: [LegacyLearnerStateDataset, ...LegacyLearnerStateDataset[]];
}
/**
 * Publication output of a concept (`concept` + `concept_alias` + `concept_redirect`). CLOSED; every field required.
 */
export interface KePublishedConceptBody {
  /**
   * Discriminant.
   */
  kind: 'concept';
  artifactId: KeLowerUuid;
  /**
   * `concept.canonical_name`, verbatim (no trimming or Unicode normalization).
   */
  canonicalName: string;
  /**
   * `concept.short_definition`, verbatim.
   */
  shortDefinition: string;
  subject: KeSubject1;
  /**
   * Every `concept_alias.alias` of the concept, verbatim, sorted ascending by UTF-16 code units, duplicate-free; `[]` when it has none.
   */
  aliases: string[];
  /**
   * `concept_redirect.to_concept_id` where `from_concept_id` is this concept (lowercase UUID), or `null` when it has no redirect.
   */
  redirectToConceptId: string | null;
}
/**
 * Publication output of a Fact Node at its `latest_published_version` (`fact_node` + that `fact_node_version` row). CLOSED; every field required.
 */
export interface KePublishedFactNodeBody {
  /**
   * Discriminant.
   */
  kind: 'fact_node';
  artifactId: KeLowerUuid1;
  conceptId: KeLowerUuid2;
  volatilityTier: KeVolatilityTier1;
  version: KeSemver;
  /**
   * `fact_node_version.canonical_value` of that version, verbatim.
   */
  canonicalValue: string;
}
/**
 * Publication output of a block at its `latest_published_version`: the header, the version, the version body and the block's composition sets. CLOSED; every field required.
 */
export interface KePublishedBlockBody {
  /**
   * Discriminant.
   */
  kind: 'block';
  artifactId: KeLowerUuid3;
  /**
   * `block.type` — a ratified block type (the Core CHECK registry; Governance can extend it, so it is not a closed enum here).
   */
  type: string;
  plane: KeBlockPlane1;
  subject: KeSubject2;
  /**
   * `block.scope` (e.g. `KPSS/tr-TR`), verbatim.
   */
  scope: string;
  /**
   * `block.supports_ref` (lowercase UUID), or `null`.
   */
  supportsRef: string | null;
  version: KeSemver1;
  /**
   * The open slot: `block_version.body` of that version, carried verbatim as JSON (its structure is out of scope of the frozen documents, Content Spec §1.4). It is canonicalized with the rest of the body (RFC 8785), so key order inside it never affects the hash; its numbers follow the RFC 8785 number rules.
   */
  body: unknown;
  /**
   * Every `block_learning_objective.learning_objective_id` of the block — a set sorted ascending by lowercase UUID text; `[]` when none.
   */
  learningObjectiveIds: KeLowerUuid4[];
  /**
   * Every `block_concept.concept_id` of the block — a set sorted ascending by lowercase UUID text; `[]` when none.
   */
  conceptIds: KeLowerUuid4[];
  /**
   * Every `block_fact_ref` row of the block, sorted ascending by `factNodeId` (lowercase UUID text), at most one per `factNodeId` (the Core primary key); `[]` when none.
   */
  factRefs: KePublishedBlockFactRef[];
  /**
   * For a block whose `type` is `quiz`: every `quiz_assessment.assessment_block_id` of it in COMPOSITION order (`position` ascending, ties broken by the lowercase UUID text), duplicate-free (`[]` when it composes none). For every other block type: `null` (the composition does not exist for it).
   */
  quizAssessmentBlockIds: KeLowerUuid4[] | null;
}
/**
 * One `block_fact_ref` row of a published block. CLOSED.
 */
export interface KePublishedBlockFactRef {
  factNodeId: KeLowerUuid5;
  resolutionMode: KeResolutionMode1;
}
/**
 * Publication output of a page (pages have no version table; Core stores only the status). CLOSED; every field required.
 */
export interface KePublishedPageBody {
  /**
   * Discriminant.
   */
  kind: 'page';
  artifactId: KeLowerUuid6;
  /**
   * `page.scope`, verbatim.
   */
  scope: string;
  /**
   * Every `page_learning_objective.learning_objective_id` of the page — a set sorted ascending by lowercase UUID text; `[]` when none.
   */
  learningObjectiveIds: KeLowerUuid4[];
  /**
   * Every `page_block` row of the page in COMPOSITION order (`position` ascending; the Core primary key makes positions unique); `[]` when the page composes nothing.
   */
  blocks: KePublishedPageBlock[];
}
/**
 * One `page_block` composition row of a published page. CLOSED. The row's `position` is not carried: the list order IS the position order.
 */
export interface KePublishedPageBlock {
  blockId: KeLowerUuid7;
  blockVersion: KeSemver2;
  resolutionMode: KeResolutionMode2;
}
export interface KePublishedArtifactBody2 {
  kind: KeArtifactKind;
  artifactId: KeLowerUuid4;
  /**
   * concept only.
   */
  canonicalName?: string;
  /**
   * concept only.
   */
  shortDefinition?: string;
  subject?: KeSubject3;
  /**
   * concept only.
   */
  aliases?: string[];
  /**
   * concept only.
   */
  redirectToConceptId?: string | null;
  conceptId?: KeLowerUuid8;
  volatilityTier?: KeVolatilityTier2;
  version?: KeSemver3;
  /**
   * fact_node only.
   */
  canonicalValue?: string;
  /**
   * block only.
   */
  type?: string;
  plane?: KeBlockPlane2;
  /**
   * block and page.
   */
  scope?: string;
  /**
   * block only.
   */
  supportsRef?: string | null;
  /**
   * block only — the open slot.
   */
  body?: unknown;
  /**
   * block and page.
   */
  learningObjectiveIds?: KeLowerUuid4[];
  /**
   * block only.
   */
  conceptIds?: KeLowerUuid4[];
  /**
   * block only.
   */
  factRefs?: KePublishedBlockFactRef[];
  /**
   * block only.
   */
  quizAssessmentBlockIds?: KeLowerUuid4[] | null;
  /**
   * page only.
   */
  blocks?: KePublishedPageBlock[];
}
/**
 * What ONE committed Core KE op did. `input`, `generated` and `effects` together let Spring replay the op deterministically and prove parity.
 */
export interface KeLegacyMutationPayload {
  op: KeAuthoringOp;
  actor: KeLegacyMutationActor;
  /**
   * REQUIRED JSON object: the op's validated input exactly as the Core service accepted it (op-specific; the per-op shapes are pinned by the Core fact materializer src/application/ke-authoring-facts.ts, W5-D1/D2, and its golden fixtures). Never carries a secret or a credential.
   */
  input: {[key: string]: unknown};
  /**
   * REQUIRED JSON object: every value Core generated or observed for the op — each generated id, each `created_at` / `updated_at` written, the sequence values, and the CAS-observed prior state the op asserted. Spring uses these verbatim and never generates its own.
   */
  generated: {[key: string]: unknown};
  /**
   * Every KE row the op inserted, updated or deleted (at least one — every listed op writes), sorted by (`table` in `KeAuthoringTable` order, then `key` by UTF-16 code units), at most one entry per (`table`, `key`).
   *
   * @minItems 1
   */
  effects: [KeLegacyMutationEffect, ...KeLegacyMutationEffect[]];
  publication?: KeLegacyMutationPublication;
  /**
   * Present iff the op wrote `validation_result` rows (`validation.run`, `review.assert_exit`): those rows, in `seq` order. Spring stores them as evidence (the validation engine is not ported in Wave 5).
   */
  validationResults?: KeLegacyValidationResult[];
}
/**
 * The Core-resolved actor of the op.
 */
export interface KeLegacyMutationActor {
  userId: KeLowerUuid9;
  role: KeRole1;
}
/**
 * One KE row written by the op.
 */
export interface KeLegacyMutationEffect {
  table: KeAuthoringTable;
  /**
   * The row identity: the RFC 8785 canonical JSON of the object `{ <key column>: <value> }` over the table's key columns (`KE_AUTHORING_TABLE_KEY_COLUMNS`), values encoded as in the snapshot rows — e.g. `{"id":"00000000-0000-4000-8000-000000000001"}`.
   */
  key: string;
  /**
   * sha256 (lowercase hex) of the RFC 8785 canonical JSON of the row AFTER the commit, encoded exactly like an authoring-snapshot row (every column, SQL NULL as `null`); `null` when the op deleted the row.
   */
  postStateHash: string | null;
}
/**
 * Present iff the op PUBLISHED an artifact (lifecycle `approved→published`, `block.promote_update_version`, `fact_node.promote_version`). Absent otherwise.
 */
export interface KeLegacyMutationPublication {
  kind: KeArtifactKind;
  artifactId: KeLowerUuid4;
  /**
   * The published legacy semver (`latest_published_version`) for a fact node or block; `null` for a concept or page (they have no version).
   */
  semver: string | null;
  bodyHash: KeSha256Hex;
}
/**
 * One Core `validation_result` row written by the op, carried verbatim as evidence.
 */
export interface KeLegacyValidationResult {
  id: KeLowerUuid10;
  /**
   * `validation_result.seq` (identity column — the Core 'latest result' order key).
   */
  seq: number;
  /**
   * `validation_result.entity_ref` (Core entity-ref text).
   */
  entityRef: string;
  /**
   * `validation_result.version` (nullable since Core migration 0012).
   */
  version: string | null;
  overall: KeValidationResultKind;
  /**
   * `validation_result.violated_codes`, in stored order.
   */
  violatedCodes: string[];
  /**
   * `validation_result.loci`, in stored order.
   */
  loci: string[];
  /**
   * `validation_result.registry_version`.
   */
  registryVersion: string;
}
/**
 * The identity and hash of ONE immutable ContentVersion. CLOSED (`additionalProperties: false`): the body, the legacy map row, owner ids and every other column can never ride along.
 */
export interface KeContentVersionPublishedPayload {
  contentVersionId: KeLowerUuid11;
  artifactKind: KeArtifactKind;
  artifactId: KeLowerUuid4;
  /**
   * Per-artifact publish sequence: 1 for the baseline, last + 1 for every shadow publish.
   */
  publishSequence: number;
  /**
   * The Core `latest_published_version` this ContentVersion corresponds to (fact node, block); `null` for a concept or page.
   */
  legacySemver: string | null;
  contentHash: KeSha256Hex1;
  origin: KeContentVersionOrigin;
  /**
   * The ContentVersion `published_at` as an RFC 3339 UTC timestamp (`Z`, up to microseconds).
   */
  publishedAt: string;
  publishedAtSource: KePublishedAtSource;
}
/**
 * The page position. First page: omit `watermark` and `cursor` — the exporter fixes W and returns it. Every following page: pass the `watermark` of the first page AND the previous page's `nextCursor`. A `cursor` without a `watermark`, or a cursor issued for another watermark, is `INVALID_CURSOR`; a watermark the source can no longer serve consistently is `SNAPSHOT_STALE` (restart from the first page).
 */
export interface KeGetAuthoringSnapshotRequest {
  /**
   * The snapshot watermark W returned by the first page.
   */
  watermark?: number;
  /**
   * Opaque continuation token from the previous page's `nextCursor`.
   */
  cursor?: string;
  /**
   * Maximum rows in this page; 1–1000, default 1000. A page never mixes two tables.
   */
  limit?: number;
}
/**
 * ONE page: rows of exactly one table at watermark W.
 */
export interface KeGetAuthoringSnapshotResponse {
  /**
   * The snapshot watermark W (`0` when Core has emitted no fact yet). Identical on every page of one snapshot.
   */
  watermark: number;
  table: KeAuthoringTable;
  /**
   * The 0-based index, within the table's full ordered row list at W, of this page's first row — the restart checkpoint.
   */
  tableRowOffset: number;
  /**
   * The rows of this page in key order. Empty only for a table that has no row at W (every table is emitted at least once, so the importer can assert it saw all 32).
   *
   * @maxItems 1000
   *
   * Items: One row in the ROW ENCODING of the contract description (every column, keyed by column name).
   */
  rows: {[key: string]: unknown}[];
  /**
   * The continuation token, or `null` on the LAST page of the snapshot (the last page of `profile_role_assignment`).
   */
  nextCursor: string | null;
}
/**
 * The concept ids to check.
 */
export interface KeGetConceptUsabilityRequest {
  /**
   * 1–500 distinct lowercase concept ids, any order.
   *
   * @minItems 1
   * @maxItems 500
   */
  conceptIds: [KeLowerUuid4, ...KeLowerUuid4[]];
}
/**
 * Exactly one entry per requested id.
 */
export interface KeGetConceptUsabilityResponse {
  /**
   * The last legacy mutation fact `aggregateVersion` the KE shadow had applied when it answered (the snapshot watermark right after the backfill).
   */
  appliedSequence: number;
  /**
   * One entry per requested id, ascending by `conceptId` (lowercase UUID text) — the same set as the request, never more, never fewer.
   *
   * @maxItems 500
   */
  concepts: KeConceptUsability[];
}
/**
 * The verdict for ONE concept id. `lifecycleStatus` is present iff the concept is known.
 */
export interface KeConceptUsability {
  conceptId: KeLowerUuid4;
  usability: KeConceptUsabilityVerdict;
  lifecycleStatus?: KeStatus1;
  /**
   * The single-hop redirect target (`concept_redirect.to_concept_id`), or `null` when there is none or the concept is unknown. A caller holding a redirected id re-points to the target and asks again.
   */
  redirectToConceptId: string | null;
}
/**
 * The new question: its caller-supplied identity, its subject, its two owners (fixed at creation; V017) and its first draft.
 */
export interface QuestionBankCreateQuestionRequest {
  questionId: QuestionBankLowerUuid;
  subject: QuestionBankSubject;
  unitOwnerId: QuestionBankLowerUuid1;
  domainOwnerId: QuestionBankLowerUuid2;
  draft: QuestionBankDraft;
}
/**
 * One complete authoring draft (stored verbatim-normalized as one append-only `question_draft_revision.body`). AUTHORING PLANE ONLY: it holds the answer key, the rubric and the rationale. Rules JSON Schema cannot express (checked by the runtime predicate and the Spring domain): `correctOptionPosition` < the number of options; option texts pairwise distinct; and, checked by the Spring application at SUBMIT and again at PUBLISH (a draft in progress may still lack them): `conceptIds` non-empty (decision T9 — only a MIGRATION_BASELINE version may carry none) with every id USABLE per `knowledgeEngine.getConceptUsability`, and every exam mapping naming an ExamVersion (`examCatalog.getExamVersion`) one of whose `sections[].curriculumSubjectId` is the mapped subject (brief C14).
 */
export interface QuestionBankDraft {
  /**
   * The question stem (non-blank).
   */
  stem: string;
  /**
   * The ordered answer options (2–11, V017 `is_learner_option_list`). The stored order is the published order; option ids are minted at publish from the version id and the 0-based position, never from correctness.
   *
   * @minItems 2
   * @maxItems 11
   */
  options: QuestionBankDraftOption[];
  /**
   * The 0-based position of the single correct option. ANSWER KEY — published only into `question_version_secret`.
   */
  correctOptionPosition: number;
  /**
   * An optional grading rubric object (secret plane), or `null`.
   */
  rubric: {} | null;
  /**
   * The explanation, or `null`. Released with the question only when `rationaleReleasePolicy` is ALWAYS (decision T7); otherwise it is published only into `question_version_secret.unreleased_rationale`.
   */
  rationale: string | null;
  rationaleReleasePolicy: QuestionBankRationaleReleasePolicy;
  /**
   * The authored difficulty (the V017 vocabulary, see QuestionBankDifficulty), or `null`.
   */
  difficulty: 'kolay' | 'orta' | 'zor' | null;
  /**
   * The Knowledge Engine concepts the question measures (plain ids, validated through the concept usability query; any order — stored ascending).
   *
   * @maxItems 50
   */
  conceptIds: QuestionBankLowerUuid3[];
  /**
   * The (exam version, curriculum subject) pairs the published version is mapped to (any order — stored ascending).
   *
   * @maxItems 20
   */
  examMappings: QuestionBankExamMapping[];
}
/**
 * The created question's authoring state, echoed for read-your-writes (§R6): status `draft`, latest revision 1.
 */
export interface QuestionBankCreateQuestionResponse {
  questionId: QuestionBankLowerUuid3;
  status: QuestionBankStatus;
  /**
   * The latest draft revision number (1 after a create).
   */
  latestRevision: number;
}
/**
 * One authored answer option: its text only (no id, no correctness flag — the id is minted at publish, the key is `correctOptionPosition`).
 */
export interface QuestionBankDraftOption {
  /**
   * The option text (non-blank).
   */
  text: string;
}
/**
 * One ID-only exam mapping (V017 `question_exam_mapping`, brief C14: there is no section key). CLOSED: it is also a field of the published event payload, so nothing else may ride along.
 */
export interface QuestionBankExamMapping {
  examVersionId: QuestionBankLowerUuid4;
  curriculumSubjectId: QuestionBankLowerUuid5;
}
/**
 * One published option: exactly the V017 `is_learner_option_list` element shape {id, text} — no correctness marker can exist here.
 */
export interface QuestionBankPublishedOption {
  id: QuestionBankLowerUuid3;
  text: string;
}
/**
 * The question to revise, the revision the change is based on, and the complete new draft (a revision is never a patch).
 */
export interface QuestionBankReviseQuestionRequest {
  questionId: QuestionBankLowerUuid3;
  /**
   * The latest revision the author edited; anything else is STALE_STATE.
   */
  basedOnRevision: number;
  draft: QuestionBankDraft;
}
/**
 * The question's authoring state after the revision: status `draft`, latest revision = basedOnRevision + 1.
 */
export interface QuestionBankReviseQuestionResponse {
  questionId: QuestionBankLowerUuid3;
  status: QuestionBankStatus;
  /**
   * The new latest draft revision number.
   */
  latestRevision: number;
}
/**
 * The question and the revision being submitted (must be the latest, else STALE_STATE).
 */
export interface QuestionBankSubmitQuestionForReviewRequest {
  questionId: QuestionBankLowerUuid3;
  /**
   * The latest draft revision — the one the reviewer will judge.
   */
  revision: number;
}
/**
 * The question's authoring state after the submit: status `review`.
 */
export interface QuestionBankSubmitQuestionForReviewResponse {
  questionId: QuestionBankLowerUuid3;
  status: QuestionBankStatus;
  /**
   * The latest draft revision number (unchanged by a submit).
   */
  latestRevision: number;
}
/**
 * The question, the revision under review (must be the latest, else STALE_STATE), the outcome and an optional note.
 */
export interface QuestionBankReviewQuestionRequest {
  questionId: QuestionBankLowerUuid3;
  /**
   * The revision under review (the latest).
   */
  revision: number;
  outcome: QuestionBankReviewOutcome;
  /**
   * An optional reviewer note (V017 bound: 4000 characters), or `null`.
   */
  note: string | null;
}
/**
 * The recorded review and the question's status after it.
 */
export interface QuestionBankReviewQuestionResponse {
  reviewId: QuestionBankLowerUuid6;
  questionId: QuestionBankLowerUuid3;
  /**
   * The reviewed revision.
   */
  revision: number;
  outcome: QuestionBankReviewOutcome;
  status: QuestionBankStatus;
}
/**
 * The question and the approved revision to publish (must be the latest, else STALE_STATE).
 */
export interface QuestionBankPublishQuestionRequest {
  questionId: QuestionBankLowerUuid3;
  /**
   * The approved latest revision.
   */
  revision: number;
}
/**
 * The minted QuestionVersion identity (learner-safe: no answer key) and the question's status after it (`published`).
 */
export interface QuestionBankPublishQuestionResponse {
  questionVersionId: QuestionBankLowerUuid3;
  questionId: QuestionBankLowerUuid3;
  /**
   * The version's gapless per-question publish sequence.
   */
  publishSequence: number;
  contentHash: QuestionBankSha256Hex;
  status: QuestionBankStatus;
}
/**
 * The identity and learner-safe facts of ONE immutable QuestionVersion. CLOSED (`additionalProperties: false`, and every nested object closed): no answer key, rubric, rationale text, correctness marker, stem or option text can ever ride along.
 */
export interface QuestionBankQuestionVersionPublishedPayload {
  questionVersionId: QuestionBankLowerUuid7;
  questionId: QuestionBankLowerUuid3;
  /**
   * The gapless per-question publish sequence (1 for a baseline import).
   */
  publishSequence: number;
  origin: QuestionBankQuestionOrigin;
  subject: QuestionBankSubject;
  /**
   * The version difficulty (QuestionBankDifficulty), or `null`.
   */
  difficulty: 'kolay' | 'orta' | 'zor' | null;
  /**
   * The measured concept ids, strictly ascending (lowercase UUID text). Empty only for MIGRATION_BASELINE (decision T9).
   *
   * @maxItems 50
   */
  conceptIds: QuestionBankLowerUuid3[];
  /**
   * The option ids in the stored (published) order: element i = `UUID.nameUUIDFromBytes(UTF-8("kpss-os:question-bank:v1:question-option:" + questionVersionId + ":" + i))` (0-based). They depend only on the version and the position — never on correctness.
   *
   * @minItems 2
   * @maxItems 11
   */
  optionIds: string[];
  /**
   * The version's exam mappings, strictly ascending by (`examVersionId`, `curriculumSubjectId`).
   *
   * @maxItems 20
   */
  examMappings: QuestionBankExamMapping[];
  rationaleReleasePolicy: QuestionBankRationaleReleasePolicy;
  contentHash: QuestionBankSha256Hex1;
  /**
   * The version `published_at` as an RFC 3339 UTC timestamp (`Z`, up to microseconds).
   */
  publishedAt: string;
}
/**
 * The CONTENT-HASH INPUT of one QuestionVersion: exactly its learner-safe stored content. NEVER carried in the event. `contentHash` = lowercase hex sha256 of the UTF-8 bytes of the RFC 8785 (JCS) canonical JSON of this object (member names sorted by UTF-16 code units; JSON.stringify string escaping). The answer key, rubric and unreleased rationale are deliberately EXCLUDED: with at most 11 options, a hash over the key would let anyone holding the learner content recover the key by trying each option. CLOSED: an extra member would silently change the hash.
 */
export interface QuestionBankPublishedQuestionBody {
  questionId: QuestionBankLowerUuid3;
  subject: QuestionBankSubject;
  /**
   * `question_version.stem`.
   */
  stem: string;
  /**
   * `question_version.options`: the stored order of {id, text}.
   *
   * @minItems 2
   * @maxItems 11
   */
  options: QuestionBankPublishedOption[];
  /**
   * `question_version.difficulty`, or `null`.
   */
  difficulty: 'kolay' | 'orta' | 'zor' | null;
  /**
   * `question_version.concept_ids`, strictly ascending.
   *
   * @maxItems 50
   */
  conceptIds: QuestionBankLowerUuid3[];
  rationaleReleasePolicy: QuestionBankRationaleReleasePolicy;
  /**
   * `question_version.released_rationale`: the rationale when the policy is ALWAYS, otherwise `null` (decision T7).
   */
  releasedRationale: string | null;
}
/**
 * The LEARNER-FACING view of one QuestionVersion (Content Delivery, Node). CLOSED at every level. Carries the question exactly as a learner may see it BEFORE answering: the stem, the options {id, text} in the stored order, the difficulty, the measured concept ids and the rationale only when its release policy is ALWAYS (decision T7). Never the answer key, rubric, unreleased rationale or any correctness marker.
 */
export interface LearnerQuestionArtifact {
  questionVersionId: QuestionBankLowerUuid9;
  subject: QuestionBankSubject;
  /**
   * `question_version.stem`.
   */
  stem: string;
  /**
   * `question_version.options` in the stored order. Option i's id is the RFC 4122 name-based UUID of (version id, i): it depends only on the version and the position, never on correctness, and the order is never rearranged around the correct option.
   *
   * @minItems 2
   * @maxItems 11
   */
  options: QuestionBankPublishedOption[];
  /**
   * The version difficulty (QuestionBankDifficulty), or `null`.
   */
  difficulty: 'kolay' | 'orta' | 'zor' | null;
  /**
   * The measured concept ids, strictly ascending (lowercase UUID text). Empty only for a MIGRATION_BASELINE version (decision T9).
   *
   * @maxItems 50
   */
  conceptIds: QuestionBankLowerUuid3[];
  /**
   * `question_version.released_rationale`: set only under the ALWAYS release policy (decision T7), otherwise `null`. Post-answer feedback is never here.
   */
  releasedRationale: string | null;
}
/**
 * The question as Assessment (Spring) serves it inside an attempt: the learner-safe content pinned by its content hash plus the attempt metadata (question id, publish sequence, release policy — whether post-answer feedback may later be released from the secure plane). CLOSED at every level; no answer-key, rubric or correctness field.
 */
export interface AttemptServingQuestionSnapshot {
  questionVersionId: QuestionBankLowerUuid3;
  questionId: QuestionBankLowerUuid3;
  /**
   * The gapless per-question publish sequence.
   */
  publishSequence: number;
  contentHash: QuestionBankSha256Hex2;
  subject: QuestionBankSubject;
  stem: string;
  /**
   * The stored option order {id, text} (see LearnerQuestionArtifact.options).
   *
   * @minItems 2
   * @maxItems 11
   */
  options: QuestionBankPublishedOption[];
  difficulty: 'kolay' | 'orta' | 'zor' | null;
  /**
   * @maxItems 50
   */
  conceptIds: QuestionBankLowerUuid3[];
  rationaleReleasePolicy: QuestionBankRationaleReleasePolicy;
}
/**
 * SECURE PLANE ONLY (Assessment grading; server-only, never public, never sent to a browser): the answer key, the rubric and both rationales of one QuestionVersion, pinned by its content hash. Derived only by the Question Bank deriver from the secure DataSource (decision T6).
 */
export interface SecureGradingArtifact {
  questionVersionId: QuestionBankLowerUuid3;
  contentHash: QuestionBankSha256Hex3;
  rationaleReleasePolicy: QuestionBankRationaleReleasePolicy;
  answerKey: SecureGradingAnswerKey;
  /**
   * `question_version_secret.rubric` (a JSON object), or `null`.
   */
  rubric: {} | null;
  /**
   * `question_version.released_rationale` (ALWAYS policy only), or `null`.
   */
  releasedRationale: string | null;
  /**
   * `question_version_secret.unreleased_rationale`: the post-answer (AFTER_ANSWER) or never-released (NEVER) rationale, or `null`.
   */
  unreleasedRationale: string | null;
}
/**
 * `question_version_secret.answer_key`: the id of the correct option (one of the version's option ids).
 */
export interface SecureGradingAnswerKey {
  correctOptionId: QuestionBankLowerUuid3;
}
/**
 * The learner-safe projection of one published Knowledge Engine `assessment` block (decision D3: `correct_answer` stays in the KE block body; learners get this ALLOW-LIST projection only). Allowed: the block identity and version, the stem, the option texts in the authored order, `measured_lo` and the difficulty, and the block's outgoing edges of the learner edge types. Everything else in the open block body is dropped — `correct_answer`, `answer_rationale`, solution references (`worked_example`), distractor metadata, any per-option correctness marker — and `misconception` edges (which tie a distractor to the misconception it encodes) are dropped too. CLOSED at every level.
 */
export interface KeAssessmentLearnerProjection {
  blockId: KeLowerUuid13;
  /**
   * Only the `assessment` block type has a learner projection.
   */
  blockType: 'assessment';
  version: KeSemver4;
  /**
   * `body.stem`.
   */
  stem: string;
  /**
   * The option texts of `body.options` in the authored order (a string option, or the `text` of an object option — every other option member is dropped); `[]` when the body has no options.
   *
   * @maxItems 11
   */
  options: KeAssessmentLearnerOption[];
  /**
   * `body.measured_lo` verbatim, or `null`.
   */
  measuredLo: string | null;
  /**
   * `body.difficulty` verbatim, or `null`.
   */
  difficulty: string | null;
  /**
   * The block's OUTGOING edges of a learner edge type, de-duplicated and sorted by (`edgeType`, `toId`) as UTF-16 code units. `misconception` (and every non-learner type) is dropped.
   */
  edges: KeAssessmentLearnerEdge[];
}
/**
 * One learner-visible option text — no correctness marker can exist here.
 */
export interface KeAssessmentLearnerOption {
  text: string;
}
/**
 * One outgoing learner edge of the assessment block.
 */
export interface KeAssessmentLearnerEdge {
  edgeType: KeAssessmentLearnerEdgeType;
  toId: KeLowerUuid4;
}
/**
 * The delivery body of a published block. CLOSED; every field required; no `kind` member (the enclosing response carries `artifactKind: block`). The block identity (`artifactId`), version and publish sequence are carried by the enclosing response / artifact (`KeGetContentVersionDeliveryResponse`), not repeated here.
 */
export interface KeDeliveryBlockBody {
  /**
   * `block.type` of the published block (one of the ratified types the projection delivers).
   */
  type: string;
  /**
   * The projected body (T9): `assessment` → the closed `KeAssessmentLearnerProjection` (question-delivery.v1) with `edges: []`; `quiz` → the allow-list projection `{quizAssessmentBlockIds, coverage}`; every other delivered type → the published `block_version.body` verbatim, which passed the forbidden key/value scan. Open slot by design (the ratified block bodies are open, Content Spec §1.4); its learner safety is the value-level scan, never this schema.
   */
  body: unknown;
}
/**
 * The delivery body of a published page: its ordered RESOLVED block-CV set, frozen when the owner route answered (C7: a tracking pin resolves at fetch time). CLOSED; every field required; no `kind` member (the enclosing response carries `artifactKind: page`).
 */
export interface KeDeliveryPageBody {
  /**
   * One entry per `page_block` row of the published page body, in COMPOSITION order (`position` = 0, 1, 2, … = the index in the published `blocks` list); `[]` when the page composes nothing.
   */
  blocks: KeDeliveryResolvedBlock[];
}
export interface KeDeliveryBody2 {
  kind?: KeArtifactKind1;
  artifactId?: KeLowerUuid14;
  /**
   * concept only.
   */
  canonicalName?: string;
  /**
   * concept only.
   */
  shortDefinition?: string;
  subject?: KeSubject4;
  /**
   * concept only.
   */
  aliases?: string[];
  /**
   * concept only.
   */
  redirectToConceptId?: string | null;
  conceptId?: KeLowerUuid15;
  volatilityTier?: KeVolatilityTier3;
  version?: KeSemver5;
  /**
   * fact_node only.
   */
  canonicalValue?: string;
  /**
   * block only.
   */
  type?: string;
  /**
   * block only — the projected body (see KeDeliveryBlockBody.body).
   */
  body?: unknown;
  /**
   * page only.
   */
  blocks?: KeDeliveryResolvedBlock[];
}
/**
 * One page composition pin resolved to the block ContentVersion it delivers (W6-K `PageBlockResolver`): pinned → the unique block CV whose `legacy_semver` equals `blockVersion` (ambiguity fails closed); tracking → the block CV with the max `publish_sequence` within the pin's MAJOR (Content_Specification §9.4), failing closed when that CV is older than the pin; missing → fails closed (no delivery body). CLOSED.
 */
export interface KeDeliveryResolvedBlock {
  blockId: KeLowerUuid16;
  blockVersion: KeSemver6;
  resolutionMode: KeResolutionMode3;
  contentVersionId: KeLowerUuid17;
  /**
   * 0-based composition position (the index of this pin in the published page `blocks` list).
   */
  position: number;
}
/**
 * The ContentVersion to deliver (on the wire: the `{contentVersionId}` path segment).
 */
export interface KeGetContentVersionDeliveryRequest {
  contentVersionId: KeLowerUuid18;
}
/**
 * The learner-safe delivery of ONE published ContentVersion. CLOSED; every field required. This exact object is also the content-api `ke_content_version` artifact body (`KeContentVersionDeliveryArtifact`, content-delivery.v1), whose artifact key is sha256(JCS(this object)).
 */
export interface KeGetContentVersionDeliveryResponse {
  contentVersionId: KeLowerUuid19;
  artifactKind: KeArtifactKind2;
  artifactId: KeLowerUuid20;
  /**
   * `content_version.publish_sequence` — the gapless per-artifact publish sequence (= the event payload `publishSequence`).
   */
  publishSequence: number;
  contentHash: KeSha256Hex2;
  deliveryProjectionVersion: KeDeliveryProjectionVersion;
  deliveryBody: KeDeliveryBody;
  deliveryHash: KeSha256Hex3;
  /**
   * For a page: exactly `deliveryBody.blocks` (the resolved block-CV set the materializer's closure rule checks, T5). For every other kind: `[]`.
   */
  resolvedBlocks: KeDeliveryResolvedBlock[];
}
/**
 * The QuestionVersion to deliver (on the wire: the `{questionVersionId}` path segment).
 */
export interface QuestionBankGetLearnerQuestionArtifactRequest {
  questionVersionId: QuestionBankLowerUuid10;
}
/**
 * The learner artifact of ONE published QuestionVersion plus the metadata that lets a consumer verify it. CLOSED at every level; no answer key, correctness marker, rubric or unreleased rationale can exist here. This exact object is also the content-api `learner_question` artifact body (`LearnerQuestionDeliveryArtifact`, content-delivery.v1; server-only in Wave 6, D-W6-13).
 */
export interface QuestionBankGetLearnerQuestionArtifactResponse {
  questionVersionId: QuestionBankLowerUuid11;
  questionId: QuestionBankLowerUuid12;
  /**
   * The gapless per-question publish sequence (= the event payload `publishSequence`).
   */
  publishSequence: number;
  rationaleReleasePolicy: QuestionBankRationaleReleasePolicy;
  contentHash: QuestionBankSha256Hex4;
  artifact: LearnerQuestionArtifact;
}
/**
 * The sealed manifest of ONE generation (`manifest.json`). Immutable once sealed; `manifestKey = sha256(JCS(this object))`. `entries` is sorted ascending by (`artifactKind`, `logicalKey`) as UTF-16 code units and holds at most one entry per (`artifactKind`, `logicalKey`); every `artifactKey` it names (READY, or HELD with a key) is present in the generation directory under the folder its `visibility` selects.
 */
export interface DeliveryManifest {
  manifestVersion: DeliveryManifestVersion;
  /**
   * The generation number (g0 = 0); the directory name is this number zero-padded to 6 digits.
   */
  generationSequence: number;
  /**
   * The `manifestKey` of the generation this one was built on (`null` for g0).
   */
  parentManifestKey: string | null;
  /**
   * Seal time, UTC (`Z`). g0 uses the fixed literal `1970-01-01T00:00:00.000Z`.
   */
  createdAt: string;
  origin: DeliveryManifestOrigin;
  sources: DeliveryManifestSources;
  /**
   * Every artifact of the generation, sorted by (`artifactKind`, `logicalKey`).
   */
  entries: DeliveryManifestEntry[];
}
/**
 * Where the generation's content came from. CLOSED; both fields required.
 */
export interface DeliveryManifestSources {
  /**
   * The legacy study-content `revision` (`getContentVersion().revision`, e.g. `rev-c46701e1`) the baseline artifacts were built from; carried forward unchanged by MATERIALIZED generations. Provenance only — never a cache key (C8).
   */
  studyContentRevision: string | null;
  /**
   * The materializer's backbone read cursor, sealed INSIDE the manifest (T4: a crash re-reads from the last sealed generation; no cursor table); `null` for g0 (nothing read yet).
   */
  backbone: DeliveryBackboneCursors | null;
}
/**
 * The per-event-type keyset cursor of the materializer: event type → the last consumed `(appendXid, eventId)`. Keys are exactly the subscribed event types (C19 exact-type subscription); a type not consumed yet is absent.
 */
export interface DeliveryBackboneCursors {
  [k: string]: DeliveryBackboneCursor | undefined;
}
/**
 * One `platform_event_backbone` keyset position `(append_xid, event_id)` (the `KeBackboneReader` order). CLOSED.
 */
export interface DeliveryBackboneCursor {
  /**
   * The `append_xid` of the last consumed row as a DECIMAL string (a PostgreSQL xid8 exceeds the JSON safe-integer range).
   */
  appendXid: string;
  /**
   * The `event_id` of the last consumed row (same-xid continuation key).
   */
  eventId: string;
}
/**
 * One artifact of a generation. CLOSED; every field required. Schema-level rules (the `if`/`then`/`else` below and in `dependentSchemas`): VISIBILITY — `artifactKind` ∈ {`secure_game_pool`, `learner_question`} ⇒ `visibility: "secure"` (D-W6-13); `artifactKind` ∈ {`catalog`, `topic`, `ke_content_version`} ⇒ `visibility: "public"`. KEY + PROVENANCE per kind — `catalog`: `logicalKey: "catalog"`; `secure_game_pool`: `logicalKey: "secure_game_pool"`; `topic`: `logicalKey` = the topic slug (= the artifact's `slug`); these three baseline kinds carry `sourceVersionId`, `sourcePublishSequence`, `sourceContentHash` and `projectionVersion` = `null`. `ke_content_version`: `logicalKey` = `sourceVersionId` = the ContentVersion id, `sourcePublishSequence` / `sourceContentHash` = the event payload's `publishSequence` / `contentHash`, `projectionVersion: "ke-delivery-v1"`. `learner_question`: `logicalKey` = `sourceVersionId` = the QuestionVersion id, `sourcePublishSequence` / `sourceContentHash` from the event payload, `projectionVersion: null`. STATUS — `READY` ⇒ `artifactKey` is a key and `heldReason` is `null`; `HELD` ⇒ `heldReason` is a non-empty reason and `artifactKey` names the withheld verified bytes, or is `null` when nothing deliverable exists (an owner answer NOT_DELIVERABLE). The `logicalKey = sourceVersionId` equality and the entry sort order are enforced by the runtime predicates (packages/contracts/src/content-delivery-contracts.ts).
 */
export interface DeliveryManifestEntry {
  artifactKind: DeliveryArtifactKind;
  /**
   * The entry's logical key within its kind (see the per-kind rule above).
   */
  logicalKey: string;
  visibility: DeliveryVisibility;
  /**
   * sha256(JCS(artifact body)) — the content address of the artifact file (`artifacts/<key>.json` or `secure/<key>.json`). Never `null` for a READY entry.
   */
  artifactKey: string | null;
  /**
   * The owner version id the artifact was fetched for (KE ContentVersion / QB QuestionVersion id, lowercase), or `null` for a baseline kind.
   */
  sourceVersionId: string | null;
  /**
   * The owner's per-artifact publish sequence, or `null` for a baseline kind.
   */
  sourcePublishSequence: number | null;
  /**
   * The owner's SOURCE content hash from the published event (verified against the fetched artifact, T5), or `null` for a baseline kind.
   */
  sourceContentHash: string | null;
  /**
   * `ke-delivery-v1` for `ke_content_version`; `null` otherwise.
   */
  projectionVersion: string | null;
  status: DeliveryEntryStatus;
  /**
   * Why a HELD entry is withheld (non-empty); `null` for READY.
   */
  heldReason: string | null;
}
/**
 * The Class-B pointer `<root>/CURRENT.json`: which sealed generation content-api serves. Swapped by write-temp + atomic rename (W6-A writer); rollback re-points to a re-verified earlier generation and sets `pinned` (T8); the materializer refuses to seal while `pinned` until `unpin`. CLOSED; every field required.
 */
export interface DeliveryPointer {
  pointerVersion: DeliveryPointerVersion;
  /**
   * The served generation's `generationSequence`.
   */
  generationSequence: number;
  manifestKey: DeliverySha256Hex;
  /**
   * The `manifestKey` the pointer named before this switch (`null` for the first pointer).
   */
  previousManifestKey: string | null;
  /**
   * Rollback hold (T8): `true` after a rollback or `pin`, cleared by `unpin`.
   */
  pinned: boolean;
  /**
   * When the pointer was written, UTC (`Z`); g0's pointer uses `1970-01-01T00:00:00.000Z`.
   */
  switchedAt: string;
  /**
   * Why the pointer was written (e.g. baseline, materialized, rollback, pin, unpin) — operator text, no business ids required.
   */
  reason: string;
}
/**
 * The legacy content version exactly as `/v1/content/version` answered it at HEAD (`getContentVersion()`); `revision` is kept unchanged (D-W6-8) and is never a cache key (C8). The additive `generationId` is NOT stored here: content-api adds it at serve time from the served generation. CLOSED.
 */
export interface DeliveryContentVersion {
  /**
   * The content format version (`1.0.0` at HEAD).
   */
  version: string;
  /**
   * The legacy study-content revision (`rev-` + 32-bit FNV-1a hex).
   */
  revision: string;
  totalQuestions: number;
  totalTopics: number;
}
/**
 * The public catalog artifact (`artifactKind: catalog`, one per generation): the study-content catalog (`getCatalog()`, subjects in curriculum order, topics in lesson order) plus the legacy content version. `/v1/content/version`, `/v1/content/catalog`, `/v1/subjects`, `/v1/subjects/:slug/topics`, `/v1/meta`'s `contentVersion` and the internal-game scope label are derived from it alone. Learner-safe: no answer, prompt or item text. CLOSED.
 */
export interface DeliveryCatalogArtifact {
  contentVersion: DeliveryContentVersion;
  /**
   * `getCatalog().totalItems` (= the pool size).
   */
  totalItems: number;
  /**
   * `getCatalog().totalTopics`.
   */
  totalTopics: number;
  /**
   * Every catalog subject in `getCatalog()` order (a subject with no topic is kept, with `topics: []`).
   */
  subjects: DeliveryCatalogSubject[];
}
/**
 * One catalog subject. CLOSED.
 */
export interface DeliveryCatalogSubject {
  slug: string;
  label: string;
  itemCount: number;
  /**
   * The subject's topics in catalog order.
   */
  topics: DeliveryCatalogTopic[];
}
/**
 * One catalog topic summary. CLOSED.
 */
export interface DeliveryCatalogTopic {
  slug: string;
  title: string;
  itemCount: number;
}
/**
 * The public topic-outline artifact (`artifactKind: topic`, one per playable lesson, `logicalKey` = `slug`): exactly the `/v1/topics/:slug` body. Sections pass through the explicit `{step, title, rule}` allow-list — never a challenge, an answer or a why-wrong text. CLOSED.
 */
export interface DeliveryTopicArtifact {
  slug: string;
  title: string;
  subjectSlug: string;
  subjectLabel: string;
  itemCount: number;
  /**
   * The lesson sections in lesson order.
   */
  sections: DeliveryTopicSection[];
}
/**
 * One lesson section outline. CLOSED.
 */
export interface DeliveryTopicSection {
  step: number;
  title: string;
  rule: string;
}
/**
 * SERVER-ONLY (`artifactKind: secure_game_pool`, `logicalKey: secure_game_pool`, stored under `secure/`, answered 404 by every public route). The internal-game question pool in EXACT `getQuestionPool()` order, so `materializeRun` / `filterByScope` reproduce the legacy internal-game payload byte for byte (T7). EXEMPT from the learner key ban: it holds the authoritative answers game-api grades with. CLOSED.
 */
export interface DeliverySecureGamePoolArtifact {
  /**
   * Every pool item (`ItemCandidate`) in `getQuestionPool()` order.
   */
  items: DeliveryGamePoolItem[];
}
/**
 * One study-content pool item (`@kpss/study-content` `ItemCandidate`), verbatim. SERVER-ONLY. CLOSED.
 */
export interface DeliveryGamePoolItem {
  id: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  correct: string;
  distractors: string[];
  shape: DeliveryGamePoolAnswerShape;
  explanation: DeliveryGamePoolExplanation;
}
/**
 * `ItemExplanation` of a pool item. SERVER-ONLY. CLOSED.
 */
export interface DeliveryGamePoolExplanation {
  kind: DeliveryGamePoolExplanationKind;
  text: string;
}
/**
 * Bounded, CLOSED payload: stable identifiers plus the server-computed result summary of the committed finalization (§C9.1). No answers, no answer key, no scope slugs.
 */
export interface GameSessionCompletedPayload {
  /**
   * The finalized game session.
   */
  sessionId: string;
  /**
   * The session owner (Supabase Auth `sub`); a plain value, not a foreign key.
   */
  userId: string;
  mode: GameSessionCompletedMode;
  /**
   * The committed finalization version.
   */
  finalizationVersion: number;
  /**
   * The server-computed total score.
   */
  totalScore: number;
  correctCount: number;
  wrongCount: number;
  isPerfect: boolean;
  /**
   * Sum of the answers' `elapsedMs`.
   */
  durationMs: number;
  /**
   * The session's `completed_at` after the finalization commit.
   */
  completedAt: string;
}
/**
 * Bounded, CLOSED payload (§C9.1).
 */
export interface NotificationCreatedPayload {
  sourceContext: NotificationSourceContext;
  sourceKey: NotificationSourceKey;
  /**
   * The user to notify (Supabase Auth `sub`); a plain value, not a foreign key.
   */
  recipientUserId: string;
  kind: NotificationKind;
  params: NotificationParams;
  /**
   * When the causing fact happened (the producer's committing transaction time).
   */
  occurredAt: string;
}
/**
 * Template parameters of the notification: at most 8 entries; each key a 1–32 character ASCII identifier (`^[A-Za-z][A-Za-z0-9_]{0,31}$`), each value a string of at most 128 characters. Never a secret, token, e-mail address or raw content body.
 */
export interface NotificationParams {
  [k: string]: string | undefined;
}
/**
 * The finalization command. On the wire the `{sessionId}` path segment must equal `sessionId`. CLOSED.
 */
export interface GameCoreFinalizeSessionRequest {
  /**
   * The game session to finalize (`game_sessions.id`).
   */
  sessionId: string;
  /**
   * The finalization version (an integer >= 1; the user path always sends 1). Stored as `game_session_finalizations.finalization_version INT CHECK > 0`.
   */
  finalizationVersion: number;
  source: GameCoreFinalizeSessionSource;
  evidence: GameCoreFinalizeEvidence;
  /**
   * When the caller issued the command (ISO-8601 UTC). Informational: never part of the evidence digest, never used for scoring.
   */
  requestedAt: string;
}
/**
 * The evidence the finalization is computed from. Its canonical JSON (keys sorted recursively, array order preserved) is the input of `evidenceDigest`. CLOSED.
 */
export interface GameCoreFinalizeEvidence {
  /**
   * The answers in ANSWER ORDER (array order is significant: combo scoring depends on it). At most 200. Every `itemId` occurs at most once (enforced by the runtime predicate and the owner; JSON Schema rejects only an exact duplicate answer).
   *
   * @maxItems 200
   */
  answers: GameCoreFinalizeEvidenceAnswer[];
}
/**
 * One answer of the evidence. It carries the CHOICE only, never a correctness flag, points, combo or the answer key: correctness is recomputed by the server from its stored session items. CLOSED.
 */
export interface GameCoreFinalizeEvidenceAnswer {
  /**
   * The session item answered (`game_answers.item_id VARCHAR(64)`); must be an item of the session, else `EVIDENCE_INVALID`.
   */
  itemId: string;
  /**
   * The selected option index, or `null` for a timeout. The `game_answers.selected_index SMALLINT` domain; an index outside the item's options is simply a wrong answer.
   */
  selectedIndex: number | null;
  /**
   * Milliseconds the learner spent on the item (`game_answers.elapsed_ms INTEGER`, >= 0).
   */
  elapsedMs: number;
}
/**
 * The command result: the stored finalization and its server-computed result. CLOSED.
 */
export interface GameCoreFinalizeSessionResponse {
  /**
   * Echo of the finalized session.
   */
  sessionId: string;
  /**
   * The STORED finalization version.
   */
  finalizationVersion: number;
  status: GameCoreFinalizeSessionStatus;
  evidenceDigest: GameCoreEvidenceDigest;
  result: GameCoreFinalizeResult;
}
/**
 * The server-computed game result (the `game_results` row; field-for-field the hand-written `GameResultDto`). Never computed from client-supplied scores. CLOSED.
 */
export interface GameCoreFinalizeResult {
  /**
   * RFC 4122 UUID string. Plain identifier only — never a cross-context foreign key.
   */
  sessionId: string;
  /**
   * The session owner (Supabase Auth `sub`); a plain value, not a foreign key.
   */
  userId: string;
  mode: GameCoreGameMode;
  scope: GameCoreFinalizeScope;
  /**
   * `correct_count SMALLINT`.
   */
  correctCount: number;
  /**
   * `wrong_count SMALLINT`.
   */
  wrongCount: number;
  /**
   * Rounded percentage of correct answers among the answered items.
   */
  accuracy: number;
  /**
   * `best_combo SMALLINT`.
   */
  bestCombo: number;
  basePoints: number;
  comboPoints: number;
  perfectBonus: number;
  /**
   * `basePoints + comboPoints + perfectBonus`.
   */
  totalScore: number;
  isPerfect: boolean;
  /**
   * Sum of the answers' `elapsedMs`.
   */
  durationMs: number;
  /**
   * When the result row was written.
   */
  createdAt: string;
}
/**
 * The session scope, as stored on the session (`game_sessions.scope`): `karisik` carries no slug, `ders` carries `subjectSlug`, `konu` carries `subjectSlug` and `topicSlug` (the hand-written `GameScope` union). CLOSED.
 */
export interface GameCoreFinalizeScope {
  mode: GameCoreScopeMode;
  /**
   * The subject slug (`ders` and `konu` only).
   */
  subjectSlug?: string;
  /**
   * The topic slug (`konu` only).
   */
  topicSlug?: string;
}
/**
 * The typed failure detail of the command. `storedVersion` is present exactly when `code` is `FINALIZATION_CONFLICT`: the stored finalization version, or `null` when the stored result predates migration 0002 (no finalization row). CLOSED.
 */
export interface GameCoreFinalizeSessionFailure {
  code: GameCoreFinalizeSessionFailureCode;
  /**
   * Human-readable diagnostic; never contains the answer key or another learner's data.
   */
  message: string;
  /**
   * `FINALIZATION_CONFLICT` only: the stored finalization version, or `null` for a pre-0002 stored result.
   */
  storedVersion?: number | null;
}
/**
 * The `topic.progress.changed` payload: the learner, the legacy topic key, the producer-defined `cause` and either the row's complete state (`deleted: false`) or `state: null` (`deleted: true`). `state` is `null` iff `deleted` (if/then/else below).
 */
export interface TopicProgressChangedPayload {
  /**
   * Owning learner (the row's `user_id`). Equals the envelope `aggregateId`.
   */
  userId: string;
  /**
   * `user_topic_progress.topic_id` (VARCHAR(128)): the legacy topic key, raw (C12, C22). Unique per learner.
   */
  topicKey: string;
  /**
   * `false` = `state` is the `user_topic_progress` row's complete state after the write; `true` = the row disappeared (a delete, a cascade or a backup import that replaced the learner's rows) and `state` is `null`.
   */
  deleted: boolean;
  cause: TopicProgressChangedCause;
  state: TopicProgressFactState;
}
/**
 * The `wrong.answer.changed` payload: the learner, the wrong answer id and either its complete state (`deleted: false`) or `state: null` (`deleted: true`, including a delete whose `ON DELETE CASCADE` also removed its review items and reviews: those removals ride their own `sr.item.state.changed` / `sr.review.recorded` facts). `state` is `null` iff `deleted`.
 */
export interface WrongAnswerChangedPayload {
  /**
   * Owning learner (the row's `user_id`). Equals the envelope `aggregateId`.
   */
  userId: string;
  /**
   * The `wrong_answers` row id.
   */
  wrongAnswerId: string;
  /**
   * `false` = `state` is the `wrong_answers` row's complete state after the write; `true` = the row disappeared (a delete, a cascade or a backup import that replaced the learner's rows) and `state` is `null`.
   */
  deleted: boolean;
  state: WrongAnswerFactState;
}
/**
 * The digest of ONE legacy free-text value (T19): `sha256` = lowercase hex SHA-256 of the value's UTF-8 bytes, `length` = the UTF-8 byte count. Used for `study_sessions.source`, `wrong_answers.source`, `wrong_answers.correct_reasoning` and the PostgreSQL `mastery_components::text` rendering (C32). The raw text reaches Spring only through the baseline route and the per-user re-baseline.
 */
export interface TextDigest {
  /**
   * Lowercase hex SHA-256 of the UTF-8 bytes of the value.
   */
  sha256: string;
  /**
   * The UTF-8 byte count of the value.
   */
  length: number;
}
/**
 * The digest of `wrong_answers.tags` (TEXT[] NOT NULL, T19): `sha256` = lowercase hex SHA-256 of the UTF-8 bytes of the RFC 8785 (JCS) serialization of the tags as a JSON array exactly as PostgreSQL `to_jsonb(tags)` renders it (array order and nesting kept, a SQL NULL element as JSON `null`; for an array of strings and nulls JCS equals ECMAScript `JSON.stringify`); `count` = the number of leaf elements (PostgreSQL `cardinality(tags)`, NULL elements included).
 */
export interface TagsDigest {
  /**
   * Lowercase hex SHA-256 of the UTF-8 bytes of the canonical JSON array.
   */
  sha256: string;
  /**
   * PostgreSQL `cardinality(tags)`: the number of leaf elements, NULL elements included.
   */
  count: number;
}
/**
 * The `sr.review.recorded` payload: the learner, the review row id, its review item and either the recorded review (`change: recorded`) or `review: null` (`change: removed`: a cascade from its review item or wrong answer, or a backup import). `review` is `null` iff `change` is `removed` (if/then/else below).
 */
export interface SrReviewRecordedPayload {
  /**
   * Owning learner (the row's `user_id`). Equals the envelope `aggregateId`.
   */
  userId: string;
  /**
   * The `sr_reviews` row id.
   */
  srReviewId: string;
  /**
   * `sr_reviews.sr_item_id`: the review item the review belongs to.
   */
  reviewItemId: string;
  change: SrReviewRecordedChange;
  review: SrReviewFactReview;
}
/**
 * The `study.session.state.changed` payload: the learner, the session id and either its complete state (`deleted: false`) or `state: null` (`deleted: true`). Emitted on `learning_fact_stream` NEXT TO (never instead of) the existing `study.session.changed` / `study.session.completed` facts on their own stream, which stay untouched for read-api. `state` is `null` iff `deleted`.
 */
export interface StudySessionStateChangedPayload {
  /**
   * Owning learner (the row's `user_id`). Equals the envelope `aggregateId`.
   */
  userId: string;
  /**
   * The `study_sessions` row id.
   */
  studySessionId: string;
  /**
   * `false` = `state` is the `study_sessions` row's complete state after the write; `true` = the row disappeared (a delete, a cascade or a backup import that replaced the learner's rows) and `state` is `null`.
   */
  deleted: boolean;
  state: StudySessionFactState;
}
/**
 * The `sr.item.state.changed` payload: the learner, the review item id and either its complete state (`deleted: false`) or `state: null` (`deleted: true`; a cross-learner tombstone rides the foreign learner's stream). Emitted NEXT TO (never instead of) the existing `review.item.changed` v1 fact. `state` is `null` iff `deleted`.
 */
export interface SrItemStateChangedPayload {
  /**
   * Owning learner (the row's `user_id`). Equals the envelope `aggregateId`.
   */
  userId: string;
  /**
   * The `sr_items` row id.
   */
  reviewItemId: string;
  /**
   * `false` = `state` is the `sr_items` row's complete state after the write; `true` = the row disappeared (a delete, a cascade or a backup import that replaced the learner's rows) and `state` is `null`.
   */
  deleted: boolean;
  state: SrItemFactState;
}
/**
 * One baseline page request: an ascending uuid keyset cursor and the page size. CLOSED: no learner selector other than the keyset, no Preparation key, no client identity.
 */
export interface GetLearningBaselineRequest {
  /**
   * The keyset cursor: return learners whose user id is strictly greater (PostgreSQL uuid order). Omit for the first page.
   */
  afterUserId?: string;
  /**
   * Learners per page, 1..20.
   */
  limit: number;
}
/**
 * One baseline page: learners in strictly ascending user id order (at most `limit`), each with its five legacy datasets and its stream watermark, all read in ONE `REPEATABLE READ READ ONLY` transaction; `nextAfterUserId` is the cursor of the next page or `null` on the last page.
 */
export interface GetLearningBaselineResponse {
  /**
   * The page's learners, strictly ascending by user id, at most the request `limit` (<= 20). Both are cross-element / cross-message rules JSON Schema does not express here (a `maxItems` <= 20 would also turn the generated TypeScript into a tuple union): the producer guarantees them and a consumer checks them (`hasLearningBaselinePageOrder`).
   */
  learners: LearningBaselineLearner[];
  /**
   * The keyset cursor for the next page (the last learner's user id), or `null` when this is the last page.
   */
  nextAfterUserId: string | null;
}
/**
 * One learner's legacy Learning state: the five progress-api datasets RAW (free text included) and the three per-stream positions read in the same snapshot. No Preparation key anywhere (T8).
 */
export interface LearningBaselineLearner {
  /**
   * The learner (`user_id`).
   */
  userId: string;
  watermark: LearningBaselineWatermark;
  /**
   * Every `study_sessions` row of the learner.
   */
  studySessions: LearningBaselineStudySession[];
  /**
   * Every `wrong_answers` row of the learner.
   */
  wrongAnswers: LearningBaselineWrongAnswer[];
  /**
   * Every `sr_items` row of the learner.
   */
  srItems: LearningBaselineSrItem[];
  /**
   * Every `sr_reviews` row of the learner.
   */
  srReviews: LearningBaselineSrReview[];
  /**
   * Every `user_topic_progress` row of the learner.
   */
  topicProgress: LearningBaselineTopicProgress[];
}
/**
 * The learner's three per-stream positions read in the SAME snapshot as the rows (C5): 0 when the learner has no row on that stream yet. The Spring shadow's cursor base is `learningFactStream` (T4); the other two are provenance.
 */
export interface LearningBaselineWatermark {
  /**
   * `study_session_stream.last_sequence` (0 when absent).
   */
  studySessionStream: number;
  /**
   * `review_item_stream.last_sequence` (0 when absent).
   */
  reviewItemStream: number;
  /**
   * `learning_fact_stream.last_sequence` (0 when absent).
   */
  learningFactStream: number;
}
/**
 * One `study_sessions` row: every column in its T22 type, `source` raw.
 */
export interface LearningBaselineStudySession {
  /**
   * `study_sessions.id`.
   */
  studySessionId: string;
  /**
   * `study_sessions.date`.
   */
  date: string;
  /**
   * `study_sessions.subject_id`.
   */
  subjectId: string;
  /**
   * `study_sessions.topic_id`.
   */
  topicId: string;
  /**
   * `study_sessions.task_id`, or `null`.
   */
  taskId: string | null;
  /**
   * `study_sessions.question_count`.
   */
  questionCount: number;
  /**
   * `study_sessions.correct`.
   */
  correct: number;
  /**
   * `study_sessions.wrong`.
   */
  wrong: number;
  /**
   * `study_sessions.blank`.
   */
  blank: number;
  /**
   * `study_sessions.duration_min`. An integer in -32768..32767 (LegacySmallint), or `null` when the column is SQL NULL.
   */
  durationMin: number | null;
  /**
   * `study_sessions.source`, RAW (the response is not an outbox envelope), or `null` when SQL NULL.
   */
  source: string | null;
  /**
   * `study_sessions.created_at`.
   */
  createdAt: string;
}
/**
 * One `wrong_answers` row: every column in its T22 type, free text raw, `photo_path` reduced to `hasPhoto`, `tags` as PostgreSQL `to_jsonb(tags)` renders it.
 */
export interface LearningBaselineWrongAnswer {
  /**
   * `wrong_answers.id`.
   */
  wrongAnswerId: string;
  /**
   * `wrong_answers.subject_id`.
   */
  subjectId: string;
  /**
   * `wrong_answers.topic_id`.
   */
  topicId: string;
  /**
   * `wrong_answers.photo_path IS NOT NULL`.
   */
  hasPhoto: boolean;
  /**
   * `wrong_answers.source`, RAW (the response is not an outbox envelope), or `null` when SQL NULL.
   */
  source: string | null;
  /**
   * `wrong_answers.difficulty`, raw and open.
   */
  difficulty: string;
  /**
   * `wrong_answers.mistake_reason` (VARCHAR(128)), raw.
   */
  mistakeReason: string;
  /**
   * `wrong_answers.correct_reasoning` (TEXT NOT NULL), RAW.
   */
  correctReasoning: string;
  /**
   * `wrong_answers.tags` (TEXT[] NOT NULL) as `to_jsonb(tags)`: element order, nesting and NULL elements exact.
   *
   * Items: One `LegacyTagsElement` (a text, a SQL NULL element as JSON `null`, or a sub-array). Spelled as an untyped `anyOf` on purpose: the neutral IR renders an untyped node as the open JSON slot (Java `List<Object>`, Kotlin `List<Any?>`, Go `[]interface{}`), so the generated bindings hold every value the schema accepts, nested and NULL elements included (T22: no importable value may fail a baseline page). A `$ref` to the multi-type `LegacyTagsElement` would collapse to a string list there.
   */
  tags: (string | null | LegacyTagsElement[])[];
  /**
   * `wrong_answers.status`, raw and open.
   */
  status: string;
  /**
   * `wrong_answers.consecutive_correct`.
   */
  consecutiveCorrect: number;
  /**
   * `wrong_answers.exam_id`, or `null`.
   */
  examId: string | null;
  /**
   * `wrong_answers.created_at`.
   */
  createdAt: string;
  /**
   * `wrong_answers.updated_at`.
   */
  updatedAt: string;
}
/**
 * One `sr_items` row: every column in its T22 type.
 */
export interface LearningBaselineSrItem {
  /**
   * `sr_items.id`.
   */
  reviewItemId: string;
  /**
   * `sr_items.ref_type`, raw and open.
   */
  refType: string;
  /**
   * `sr_items.topic_id`. A string of 0-128 code points (LegacyKey128), or `null` when the column is SQL NULL.
   */
  topicId: string | null;
  /**
   * `sr_items.wrong_answer_id`, or `null`.
   */
  wrongAnswerId: string | null;
  /**
   * `sr_items.current_step`.
   */
  currentStep: number;
  /**
   * `sr_items.next_review_date`.
   */
  nextReviewDate: string;
  /**
   * `sr_items.status`, raw and open.
   */
  status: string;
  /**
   * `sr_items.lapse_count`.
   */
  lapseCount: number;
  /**
   * `sr_items.created_at`.
   */
  createdAt: string;
  /**
   * `sr_items.updated_at`.
   */
  updatedAt: string;
}
/**
 * One `sr_reviews` row: every column in its T22 type.
 */
export interface LearningBaselineSrReview {
  /**
   * `sr_reviews.id`.
   */
  srReviewId: string;
  /**
   * `sr_reviews.sr_item_id`.
   */
  reviewItemId: string;
  /**
   * `sr_reviews.result`, raw and open.
   */
  result: string;
  /**
   * `sr_reviews.step_before`.
   */
  stepBefore: number;
  /**
   * `sr_reviews.step_after`.
   */
  stepAfter: number;
  /**
   * `sr_reviews.reviewed_at`.
   */
  reviewedAt: string;
}
/**
 * One `user_topic_progress` row: every column in its T22 type, `mastery_components` as its PostgreSQL `::text` rendering (T19: the exact bytes the fact digests), `mastery_input_version` (BIGINT) as decimal text so no value above 2^53 is rounded. `progressId`, `masteryInputVersion` and `updatedAt` are outside the canonical mirror form (T19, D-W7-14) but are returned raw like every other column.
 */
export interface LearningBaselineTopicProgress {
  /**
   * `user_topic_progress.id`.
   */
  progressId: string;
  /**
   * `user_topic_progress.topic_id`.
   */
  topicKey: string;
  /**
   * `user_topic_progress.is_completed`.
   */
  isCompleted: boolean;
  /**
   * `user_topic_progress.mastery_score`.
   */
  masteryScore: number;
  /**
   * `user_topic_progress.mastery_components::text` (the deterministic PostgreSQL rendering), or `null` when the JSONB column is SQL NULL.
   */
  masteryComponentsText: string | null;
  /**
   * `user_topic_progress.mastery_calculated_at`. A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
   */
  masteryCalculatedAt: string | null;
  /**
   * `user_topic_progress.mastery_input_version` (BIGINT) as decimal text.
   */
  masteryInputVersion: string;
  /**
   * `user_topic_progress.created_at`.
   */
  createdAt: string;
  /**
   * `user_topic_progress.updated_at`.
   */
  updatedAt: string;
}
/**
 * The `planner.program-day.state.changed` payload: the learner, the writer (`cause`) and the COMPLETE state of one `program_days` row after the write (every column; `note` / `editNote` = the T19 `TextDigestOrNull` of `program_days.note` / `edit_note`, `null` iff SQL NULL; dates as T22 tokens), plus its `rowSha256`. `cause` (`PlannerFactCause`) names the legacy writer whose statement wrote the row (T4). Legacy has no `program_days` delete writer, so there is no tombstone form.
 */
export interface PlannerProgramDayStateChangedPayload {
  /**
   * Owning learner (`program_days.user_id`). Equals the envelope `aggregateId`.
   */
  userId: string;
  /**
   * The `program_days` row id (`program_days.id`).
   */
  programDayId: string;
  cause: PlannerFactCause;
  /**
   * `program_days.date` (DATE NOT NULL), as LegacyDate (`UNREPRESENTABLE` for BC, a five-digit year or +/-infinity).
   */
  dayDate: string;
  /**
   * `program_days.day_number` (SMALLINT), exact. The legacy 1..82 CHECK is NOT assumed (C4; the T2 mirror has no such CHECK).
   */
  dayNumber: number;
  /**
   * `program_days.phase` (VARCHAR(32)), RAW and OPEN: 0-32 code points. Documented values (description only, never enforced): `temel`, `gelisim`, `deneme`, `taper`, `sinav`.
   */
  phase: string;
  /**
   * `program_days.is_buffer`.
   */
  isBuffer: boolean;
  /**
   * `program_days.is_exam_day`.
   */
  isExamDay: boolean;
  /**
   * `program_days.is_rest_day` (no legacy writer ever resets it, T11).
   */
  isRestDay: boolean;
  note: TextDigestOrNull;
  editNote: TextDigestOrNull;
  /**
   * `program_days.edited_at` (TIMESTAMPTZ, nullable). A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
   */
  editedAt: string | null;
  /**
   * `program_days.closed_at` (TIMESTAMPTZ, nullable): non-null iff the day is sealed (T7). A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
   */
  closedAt: string | null;
  /**
   * `program_days.created_at` (TIMESTAMPTZ NOT NULL).
   */
  createdAt: string;
  /**
   * `program_days.updated_at` (TIMESTAMPTZ NOT NULL).
   */
  updatedAt: string;
  /**
   * `row_sha256` (T6): lowercase hex SHA-256 of the UTF-8 bytes of the canonical JSON (planner-api `events/canonical-json.ts` rules: object keys sorted recursively by UTF-16 code unit, arrays in order, ECMAScript `JSON.stringify` escaping, no whitespace) of this row's ROW STATE — every field of this payload except `cause`, `rowSha256`, with free text in its digest form. The same value is computed for the same legacy row from a baseline page (golden contracts/conformance/planner.row-digest.v1.golden.json; TS reference packages/contracts/src/planner-row-digest.ts; Java `PlannerRowDigest`, W8-D). The producer computes it; a consumer may recompute it.
   */
  rowSha256: string;
}
/**
 * The `planner.task.state.changed` payload: the learner, the writer (`cause`), the COMPLETE state of one `tasks` row after the write (every column; `title` / `cancel_note` as T19 digests; an oversize topic key as `topicKeyOversize`; dates as T22 tokens), its `rowSha256`, and the recorded inputs. `cause` (`PlannerFactCause`) names the legacy writer whose statement wrote the row (T4); `title` = the T19 `TextDigest` of `tasks.title`; `cancelNote` = the `TextDigestOrNull` of `tasks.cancel_note` (`null` iff SQL NULL); `topicKeyOversize` = the `TextDigestOrNull` of a `topic_key` longer than 128 code points (T2), else `null`; `carryInput` (`PlannerTaskCarryInput`) is non-null only on the SOURCE-task fact of a carry (the row legacy marked `devredildi`) and `null` on the inserted child and on every `rest_day` fact (C19); `reconcileInput` (`PlannerTaskReconcileInput`) is non-null exactly on a `reconciled` fact. Legacy has no `tasks` delete writer, so there is no tombstone form. Schema-level couplings (`dependentSchemas`; every property is required, so each applies to every payload): (1) `topicKey` non-null => `topicKeyOversize` null; (2) `cause` other than `carryover` => `carryInput` null; (3) `cause` `reconciled` <=> `reconcileInput` non-null. The rule that only the carry SOURCE (never the inserted child) carries `carryInput` is a producer rule JSON Schema cannot see.
 */
export interface PlannerTaskStateChangedPayload {
  /**
   * Owning learner (`tasks.user_id`). Equals the envelope `aggregateId`.
   */
  userId: string;
  /**
   * The `tasks` row id (`tasks.id`).
   */
  taskId: string;
  /**
   * `tasks.program_day_id` (the task's day).
   */
  programDayId: string;
  cause: PlannerFactCause;
  /**
   * `tasks.subject_key` (TEXT, nullable; the closed `@kpss/curriculum` subject set by CHECK), raw: a string of 0-128 code points, or `null` when SQL NULL.
   */
  subjectKey: string | null;
  /**
   * `tasks.topic_key` (TEXT, nullable), raw when it has at most 128 code points; `null` when the column is SQL NULL OR longer than 128 code points (then `topicKeyOversize` carries its digest). Exactly one of `topicKey` / `topicKeyOversize` is non-null when the column is non-null; both are `null` iff the column is SQL NULL.
   */
  topicKey: string | null;
  topicKeyOversize: TextDigestOrNull;
  /**
   * `tasks.type` (VARCHAR(32)), RAW and OPEN: 0-32 code points. Documented values (description only): `konu_calisma`, `soru_cozumu`, `tekrar`, `deneme`, `deneme_analizi`, `yanlis_analizi`.
   */
  type: string;
  title: TextDigest;
  /**
   * `tasks.target_questions` (SMALLINT, nullable). An integer in -32768..32767 (LegacySmallint), or `null` when the column is SQL NULL.
   */
  targetQuestions: number | null;
  /**
   * `tasks.status` (VARCHAR(32)), RAW and OPEN: 0-32 code points. Documented values (description only): `bekliyor`, `tamamlandi`, `devredildi`, `iptal`.
   */
  status: string;
  /**
   * `tasks.carried_from_task_id` (UUID, nullable): the carry / rest-day source task, or `null`.
   */
  carriedFromTaskId: string | null;
  /**
   * `tasks.carry_count` (SMALLINT NOT NULL), exact (a rest-day child has 0, C19).
   */
  carryCount: number;
  /**
   * `tasks.sort_order` (SMALLINT NOT NULL), exact.
   */
  sortOrder: number;
  /**
   * `tasks.completed_at` (TIMESTAMPTZ, nullable). A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
   */
  completedAt: string | null;
  cancelNote: TextDigestOrNull;
  /**
   * `tasks.created_at` (TIMESTAMPTZ NOT NULL).
   */
  createdAt: string;
  /**
   * `tasks.updated_at` (TIMESTAMPTZ NOT NULL).
   */
  updatedAt: string;
  /**
   * `row_sha256` (T6): lowercase hex SHA-256 of the UTF-8 bytes of the canonical JSON (planner-api `events/canonical-json.ts` rules: object keys sorted recursively by UTF-16 code unit, arrays in order, ECMAScript `JSON.stringify` escaping, no whitespace) of this row's ROW STATE — every field of this payload except `cause`, `rowSha256`, `carryInput`, `reconcileInput`, with free text in its digest form. The same value is computed for the same legacy row from a baseline page (golden contracts/conformance/planner.row-digest.v1.golden.json; TS reference packages/contracts/src/planner-row-digest.ts; Java `PlannerRowDigest`, W8-D). The producer computes it; a consumer may recompute it.
   */
  rowSha256: string;
  carryInput: PlannerTaskCarryInput;
  reconcileInput: PlannerTaskReconcileInput;
}
/**
 * One baseline page request: an ascending uuid keyset cursor and the page size. CLOSED: no learner selector other than the keyset, no Preparation key, no client identity.
 */
export interface GetPlannerBaselineRequest {
  /**
   * The keyset cursor: return learners whose user id is strictly greater (PostgreSQL uuid order). Omit for the first page.
   */
  afterUserId?: string;
  /**
   * Learners per page, 1..10.
   */
  limit: number;
}
/**
 * One baseline page: learners in strictly ascending user id order (at most `limit`), each with its rows and stream positions, all read in ONE `REPEATABLE READ READ ONLY` transaction; `nextAfterUserId` is the cursor of the next page or `null` on the last page.
 */
export interface GetPlannerBaselineResponse {
  /**
   * The page's learners, strictly ascending by user id, at most the request `limit` (<= 10). Both are cross-element / cross-message rules JSON Schema does not express here: the producer guarantees them and a consumer checks them (`hasPlannerBaselinePageOrder`).
   */
  learners: PlannerBaselineLearner[];
  /**
   * The keyset cursor for the next page (the last learner's user id), or `null` when this is the last page.
   */
  nextAfterUserId: string | null;
}
/**
 * One learner's legacy Planner state: every `program_days` and `tasks` row RAW and both stream positions, read in the same snapshot. No Preparation key anywhere (T8).
 */
export interface PlannerBaselineLearner {
  /**
   * The learner (`user_id`).
   */
  userId: string;
  /**
   * `planner_stream.last_sequence` of the learner, read in the SAME snapshot as the rows (0 when absent): provenance of the `planner.day.changed` stream.
   */
  plannerStreamPosition: number;
  /**
   * `planner_fact_stream.last_sequence` of the learner, read in the SAME snapshot as the rows (0 when absent): the Spring shadow's cursor base (snapshot@W + the `learner_planner_facts` tail with `aggregateVersion` > W = the current legacy state).
   */
  plannerFactStreamPosition: number;
  /**
   * Every `program_days` row of the learner (producer order: `date`, then `id`; a consumer keys rows by id).
   */
  days: PlannerBaselineProgramDay[];
  /**
   * Every `tasks` row of the learner (producer order: the task's day `date`, `sort_order`, `id`, the T4 fact order; a consumer keys rows by id).
   */
  tasks: PlannerBaselineTask[];
}
/**
 * One `program_days` row: every column in its T22 type, free text raw plus digest, and the row's `rowSha256`. `noteDigest` / `editNoteDigest` are the T19 digests (`TextDigestOrNull`) of `note` / `editNote`, `null` iff the raw value is `null`: exactly the values the facts carry as `note` / `editNote`.
 */
export interface PlannerBaselineProgramDay {
  /**
   * `program_days.id`.
   */
  programDayId: string;
  /**
   * `program_days.date`, as LegacyDate.
   */
  dayDate: string;
  /**
   * `program_days.day_number`, exact (no 1..82 assumption).
   */
  dayNumber: number;
  /**
   * `program_days.phase`, raw and open (0-32 code points).
   */
  phase: string;
  /**
   * `program_days.is_buffer`.
   */
  isBuffer: boolean;
  /**
   * `program_days.is_exam_day`.
   */
  isExamDay: boolean;
  /**
   * `program_days.is_rest_day`.
   */
  isRestDay: boolean;
  /**
   * `program_days.note`, RAW (the response is not an outbox envelope), or `null` when SQL NULL.
   */
  note: string | null;
  noteDigest: TextDigestOrNull;
  /**
   * `program_days.edit_note`, RAW (the response is not an outbox envelope), or `null` when SQL NULL.
   */
  editNote: string | null;
  editNoteDigest: TextDigestOrNull;
  /**
   * `program_days.edited_at`. A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
   */
  editedAt: string | null;
  /**
   * `program_days.closed_at`. A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
   */
  closedAt: string | null;
  /**
   * `program_days.created_at`.
   */
  createdAt: string;
  /**
   * `program_days.updated_at`.
   */
  updatedAt: string;
  /**
   * The row's `row_sha256` (T6): the SAME value a `planner.program-day.state.changed` fact of the same legacy row carries, computed over the row state `{userId: <the learner>, programDayId, dayDate, dayNumber, phase, isBuffer, isExamDay, isRestDay, note: noteDigest, editNote: editNoteDigest, editedAt, closedAt, createdAt, updatedAt}`.
   */
  rowSha256: string;
}
/**
 * One `tasks` row: every column in its T22 type, free text raw plus digest, the topic key in its T2 / T19 form, and the row's `rowSha256`. `titleDigest` (`TextDigest`) and `cancelNoteDigest` (`TextDigestOrNull`, `null` iff `cancelNote` is `null`) are the T19 digests of `title` / `cancelNote`: exactly the values the facts carry as `title` / `cancelNote`. `topicKeyOversize` (`TextDigestOrNull`) is the digest of a `topic_key` longer than 128 code points (then `topicKey` is `null`), else `null`.
 */
export interface PlannerBaselineTask {
  /**
   * `tasks.id`.
   */
  taskId: string;
  /**
   * `tasks.program_day_id`.
   */
  programDayId: string;
  /**
   * `tasks.subject_key`, raw (0-128 code points), or `null`.
   */
  subjectKey: string | null;
  /**
   * `tasks.topic_key` raw when at most 128 code points; `null` when SQL NULL or longer (then `topicKeyOversize`). The same T2 / T19 form as the fact: the mirror never stores an oversize raw key.
   */
  topicKey: string | null;
  topicKeyOversize: TextDigestOrNull;
  /**
   * `tasks.type`, raw and open (0-32 code points).
   */
  type: string;
  /**
   * `tasks.title` (TEXT NOT NULL), RAW.
   */
  title: string;
  titleDigest: TextDigest;
  /**
   * `tasks.target_questions`. An integer in -32768..32767 (LegacySmallint), or `null` when the column is SQL NULL.
   */
  targetQuestions: number | null;
  /**
   * `tasks.status`, raw and open (0-32 code points).
   */
  status: string;
  /**
   * `tasks.carried_from_task_id`, or `null`.
   */
  carriedFromTaskId: string | null;
  /**
   * `tasks.carry_count`, exact.
   */
  carryCount: number;
  /**
   * `tasks.sort_order`, exact.
   */
  sortOrder: number;
  /**
   * `tasks.completed_at`. A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
   */
  completedAt: string | null;
  /**
   * `tasks.cancel_note`, RAW (the response is not an outbox envelope), or `null` when SQL NULL.
   */
  cancelNote: string | null;
  cancelNoteDigest: TextDigestOrNull;
  /**
   * `tasks.created_at`.
   */
  createdAt: string;
  /**
   * `tasks.updated_at`.
   */
  updatedAt: string;
  /**
   * The row's `row_sha256` (T6): the SAME value a `planner.task.state.changed` fact of the same legacy row carries, computed over the row state `{userId: <the learner>, taskId, programDayId, subjectKey, topicKey, topicKeyOversize, type, title: titleDigest, targetQuestions, status, carriedFromTaskId, carryCount, sortOrder, completedAt, cancelNote: cancelNoteDigest, createdAt, updatedAt}`.
   */
  rowSha256: string;
}
/**
 * The learner whose AI learner context is requested. `userId` is accepted only from the authenticated internal caller `ai-api`. The Preparation is NOT a request field: read-api resolves the learner's selected Preparation itself (§R5.2) — a caller can never point the read at another Preparation. CLOSED: no other selector.
 */
export interface GetAiLearnerContextRequest {
  /**
   * The learner. Strict UUID.
   */
  userId: string;
}
/**
 * The learner's AI learner context for ONE Preparation (§R5.2 — never an aggregate across Preparations) with its freshness metadata (§R7). `status` is `warming` exactly when the Preparation is not yet resolved (`preparationId` null) or any source is still WARMING; then NO data field is present (never a guess) and the caller falls back to its owner Queries. `status` is `ready` exactly when the Preparation is resolved and no source is warming; then `dueReviewsCount`, `todayProgram` and `recentExams` are present and `todayActivity` / `studySummary` are present unless W10-P left them out of v1 (§7). `sources` lists every `AiLearnerContextSourceName` exactly once, in that enum's order (a predicate-level rule: `isGetAiLearnerContextResponse`).
 */
export interface GetAiLearnerContextResponse {
  /**
   * `ready`: every data field below is served from L4. `warming`: the Preparation is unresolved or a source is WARMING — no data field is present.
   */
  status: 'ready' | 'warming';
  /**
   * The Preparation the context is scoped to (resolved by read-api from its learner-home scope cache, read only), or `null` while it is not yet resolved (then `status` is `warming`).
   */
  preparationId: string | null;
  /**
   * The projection version every row was read at (`readActiveProjectionVersion`, inside the same snapshot).
   */
  projectionVersion: number;
  /**
   * The Europe/Istanbul calendar date the `today`-filtered fields were computed for (`app_today()` semantics, D-W10-7).
   */
  today: string;
  /**
   * EXACTLY one freshness entry per AI learner-context source (every `AiLearnerContextSourceName` once, in that enum's order), read in the SAME snapshot as the data (§R7).
   *
   * @minItems 4
   * @maxItems 4
   */
  sources: AiLearnerContextSourceFreshness[];
  todayActivity?: AiLearnerContextTodayActivity;
  studySummary?: AiLearnerContextStudySummary;
  /**
   * Active review items due on or before `today`. Present exactly when `status` is `ready`.
   */
  dueReviewsCount?: number;
  todayProgram?: AiLearnerContextTodayProgram;
  /**
   * The learner's most recent practice exams (at most `AI_COACH_CONTEXT_MAX_EXAMS` = 5, newest first: `exam_date` DESC, then `exam_created_at` DESC, then `exam_id`). Present exactly when `status` is `ready`.
   *
   * @maxItems 5
   */
  recentExams?: AiLearnerContextExam[];
}
/**
 * Today's study activity (legacy `today_*` sums of progress `ai-context`). Optional: absent while `warming`, and absent in `ready` when W10-P could not prove the mirror exact (WAVE10 §3.7 risk 4).
 */
export interface AiLearnerContextTodayActivity {
  /**
   * Questions solved today (legacy Σ `question_count`).
   */
  questions: number;
  /**
   * Study minutes today (legacy Σ `duration_min`).
   */
  studyMinutes: number;
}
/**
 * The legacy recent study summary: ALL-TIME sums under the legacy label `periodDays: 14` (D-W10-19). Optional for the same reason as `todayActivity`.
 */
export interface AiLearnerContextStudySummary {
  /**
   * Legacy label (`AI_COACH_CONTEXT_DAYS`); the sums are all-time. Always 14.
   */
  periodDays: 14;
  /**
   * All-time questions (legacy Σ `question_count`).
   */
  totalQuestions: number;
  /**
   * All-time correct answers COUNT (legacy Σ `correct`). A count, never an answer key.
   */
  correct: number;
  /**
   * All-time wrong answers count (legacy Σ `wrong`).
   */
  wrong: number;
  /**
   * All-time blank answers count (legacy Σ `blank`).
   */
  blank: number;
  /**
   * All-time study minutes (legacy Σ `duration_min`).
   */
  studyMinutes: number;
}
/**
 * Today's program day. Present exactly when `status` is `ready`.
 */
export interface AiLearnerContextTodayProgram {
  /**
   * The program day number, or `null` when there is no program day today.
   */
  dayNumber: number | null;
  /**
   * Whether today is a rest day (`false` when there is no program day).
   */
  isRestDay: boolean;
  /**
   * Today's tasks in program order (`sort_order`).
   *
   * @maxItems 100
   */
  tasks: AiLearnerContextTask[];
}
/**
 * The freshness of one source for this learner (§R7), read in the same snapshot as the data.
 */
export interface AiLearnerContextSourceFreshness {
  source: AiLearnerContextSourceName;
  /**
   * The learner's last applied stream sequence of this source; 0 when nothing has been applied.
   */
  watermark: number;
  freshness: AiLearnerContextFreshness;
}
/**
 * One task of today's program day. The title is the ONLY free text of this contract.
 */
export interface AiLearnerContextTask {
  /**
   * The task title (1–200 code points).
   */
  title: string;
  /**
   * The task's curriculum subject key (the consumer renders the subject name), or `null`.
   */
  subjectKey: string | null;
  /**
   * The task status — exactly the `PlannerTaskStatus` set (`planner.day.changed` v1); the consumer derives `isCompleted` as `status = 'tamamlandi'`.
   */
  status: 'bekliyor' | 'tamamlandi' | 'devredildi' | 'iptal';
}
/**
 * One recent practice exam: type, date and net only (L4 holds no exam name or duration, D-W10-15).
 */
export interface AiLearnerContextExam {
  /**
   * The exam date.
   */
  examDate: string;
  /**
   * The practice exam type — exactly the `AssessmentExamType` set (`assessment.exam.changed` v1).
   */
  examType: 'genel_deneme' | 'gy_brans' | 'gk_brans' | 'konu_denemesi';
  /**
   * The exam's total net: Σ of its subject nets (each NUMERIC(5,2)); producers round the sum to two decimals.
   */
  totalNet: number;
}
/**
 * One tool invocation as sent to an owner Command. Every field is required.
 */
export interface AiToolInvocation {
  /**
   * The registered tool name: 3–64 characters, lowercase ASCII letter first, then lowercase letters, digits, `_`, `.` or `-`.
   */
  toolName: string;
  /**
   * The registered tool version (≥ 1); a proposal for an unknown version is refused with `UNKNOWN_TOOL_VERSION`.
   */
  toolVersion: number;
  /**
   * The stable operation identity (RFC 9562 v5 UUID of `threadId:assistantTurnId:callIndex`); the owner deduplicates by it.
   */
  operationId: string;
  scope: AiToolInvocationScope;
  /**
   * The tool's validated argument object (its shape is the owner Command's, validated by the tool's versioned schema in the gateway registry). Never carries a scope key.
   */
  args: {[key: string]: unknown};
  confirmation: AiToolInvocationConfirmation;
}
/**
 * The SERVER-DERIVED scope; never model-supplied (§AI19).
 */
export interface AiToolInvocationScope {
  /**
   * The authenticated learner (from the service-authenticated request context, never from the model).
   */
  userId: string;
  /**
   * The learner's resolved Preparation, or `null` when none is resolved.
   */
  preparationId: string | null;
}
/**
 * How the invocation was (or must be) confirmed.
 */
export interface AiToolInvocationConfirmation {
  mode: AiToolConfirmationMode;
  /**
   * The instant the same principal confirmed, as an RFC 3339 UTC timestamp (`Z`, up to microsecond precision), or `null` while unconfirmed (always `null` for `suggest_only`).
   */
  confirmedAt: string | null;
}
/**
 * One immutable scoring policy. CLOSED: a field added later is a deliberate contract change (a new versioned file). The cross-field rules JSON Schema cannot express — `policyHash` equals the hash of the content and `id` equals the deterministic identity — are checked by the hand-written predicates (`hasExamScoringPolicyIntegrity`) and by the Spring record (W9-K).
 */
export interface ExamScoringPolicy {
  id: QuestionBankLowerUuid13;
  examVersionId: QuestionBankLowerUuid14;
  ruleKind: ExamScoringRuleKind;
  /**
   * How many wrong answers cancel one correct answer (SMALLINT, CHECK > 0). KPSS v1: 4.
   */
  wrongAnswersPerDeduction: number;
  /**
   * The decimal scale of every net (always 2: the legacy `NUMERIC(5,2)` net, V022 CHECK = 2).
   */
  netScale: number;
  /**
   * sha256 (lowercase hex) of the RFC 8785 canonical JSON of `{examVersionId, netScale, provenance, ruleKind, wrongAnswersPerDeduction}`.
   */
  policyHash: string;
  /**
   * Where the rule comes from, verbatim (1-500 characters, the V022 CHECK). KPSS v1: `legacy:services/exams-api/src/domain/net-calculator.ts + src/domain/net.ts`.
   */
  provenance: string;
}
/**
 * One attempt as its owner sees it: the questions in position order and the selections recorded so far (a question with no row is unanswered). Identical before and after submit apart from `status`: the graded outcome is `LearnerResultView`, the answer key never appears.
 */
export interface LearnerAttemptView {
  attemptId: QuestionBankLowerUuid15;
  status: AssessmentAttemptStatus;
  /**
   * Every attempt question in strictly ascending `position` order (1..n, contiguous), unique by `snapshot.questionVersionId` (producer guarantees checked by `hasLearnerAttemptViewIntegrity`).
   *
   * @minItems 1
   * @maxItems 120
   */
  questions: LearnerAttemptQuestion[];
  /**
   * The recorded selections, at most one per attempt question, in question position order; every `questionVersionId` is a question of this attempt and every non-null `selectedOptionId` is one of that question's option ids (`hasLearnerAttemptViewIntegrity`).
   *
   * @maxItems 120
   */
  responses: LearnerAttemptResponse[];
}
/**
 * The graded result of one SUBMITTED attempt: per-subject tallies only. No per-question outcome, no key, no scoring-policy field (D-W9-8, T10).
 */
export interface LearnerResultView {
  attemptId: QuestionBankLowerUuid16;
  /**
   * When the attempt was submitted (`attempt.submitted_at`), RFC 3339 UTC.
   */
  submittedAt: string;
  /**
   * One section per Question Bank subject present in the attempt (at most the 5 subject wire values), unique, in ascending ordinal order of `subject` (`hasLearnerResultViewIntegrity`).
   *
   * @minItems 1
   * @maxItems 5
   */
  sections: LearnerResultSection[];
}
/**
 * One stored result of the learner (`assessment_result` + its sections). Topic rows, `note`, timestamps, provenance columns and the scoring-policy pin stay server-side.
 */
export interface HistoricalResultView {
  id: QuestionBankLowerUuid17;
  origin: AssessmentResultOrigin;
  /**
   * The result date (`assessment_result.result_date`; the legacy `exams.date` for a baseline result).
   */
  resultDate: string;
  /**
   * The result name, verbatim (legacy `exams.name` for a baseline result).
   */
  name: string;
  /**
   * The legacy publisher verbatim, or `null` (SQL NULL, or a Spring attempt).
   */
  publisher: string | null;
  /**
   * The legacy exam type verbatim (`exams.type`, VARCHAR(32)) for a baseline result, `null` for a Spring attempt.
   */
  type: string | null;
  /**
   * Total question count (SMALLINT, > 0).
   */
  totalQuestions: number;
  /**
   * The result's sections (possibly empty), unique by `sectionKey`, in ascending ordinal order of `sectionKey` (`hasHistoricalResultViewIntegrity`).
   *
   * @maxItems 64
   */
  sections: HistoricalResultSection[];
}
/**
 * Start an attempt (D-W9-6): an explicit ordered list of pinned question versions supplied by the BFF. The user and Preparation are server-derived (JWT `sub` → the baseline Preparation, D-W9-7); no selector exists.
 */
export interface StartAttemptRequest {
  /**
   * The attempt's question versions in position order, unique, 1..120 (≤ Σ questionCount of the pinned ExamVersion).
   *
   * @minItems 1
   * @maxItems 120
   */
  questionVersionIds: string[];
}
/**
 * Record (or replace, before submit) the learner's selection for one attempt question; the attempt and question are path parameters.
 */
export interface RecordAnswerRequest {
  /**
   * The selected option id (lowercase canonical UUID), or `null` = blank.
   */
  selectedOptionId: string | null;
}
/**
 * The CLOSED, bounded payload of one graded attempt.
 */
export interface AssessmentAttemptCompletedPayload {
  attemptId: QuestionBankLowerUuid18;
  userId: QuestionBankLowerUuid19;
  preparationId: QuestionBankLowerUuid20;
  examVersionId: QuestionBankLowerUuid21;
  scoringPolicyId: QuestionBankLowerUuid22;
  /**
   * When the attempt was submitted (`attempt.submitted_at`), RFC 3339 UTC.
   */
  completedAt: string;
  /**
   * One section per Question Bank subject present in the attempt (maxItems = the 5 `QuestionSubject` wire values), unique, in ascending ordinal order of `subject`.
   *
   * @minItems 1
   * @maxItems 5
   */
  sections: AssessmentAttemptCompletedSection[];
  /**
   * Every attempt question in position order, unique by `questionVersionId` (1..120, D-W9-6). The section tallies sum to exactly these outcomes (`hasAssessmentAttemptCompletedTallyIntegrity`).
   *
   * @minItems 1
   * @maxItems 120
   */
  questions: AssessmentAttemptCompletedQuestion[];
}
/**
 * One baseline page request: an ascending uuid keyset cursor and the page size. CLOSED: no user selector other than the keyset, no Preparation key, no client identity.
 */
export interface GetHistoricalResultsBaselineRequest {
  /**
   * The keyset cursor: return users whose id is strictly greater (PostgreSQL uuid order). Omit for the first page.
   */
  afterUserId?: string;
  /**
   * Users per page, 1..20.
   */
  limit: number;
}
/**
 * One baseline page: users in strictly ascending user id order (at most `limit`), each with the full exam set and watermark, all read in ONE `REPEATABLE READ READ ONLY` transaction; `nextAfterUserId` is the cursor of the next page (the last user's id) or `null` on the last page.
 */
export interface GetHistoricalResultsBaselineResponse {
  /**
   * The page's users, strictly ascending by user id, at most the request `limit` (<= 20). Ordering and the cursor rule are cross-element rules the producer guarantees and a consumer checks (`hasHistoricalResultsBaselinePageOrder`).
   *
   * @maxItems 20
   */
  users: HistoricalBaselineUser[];
  /**
   * The keyset cursor for the next page (the last user's id), or `null` when this is the last page.
   */
  nextAfterUserId: string | null;
}
/**
 * One question of an attempt at its position: the pinned learner-safe snapshot exactly as Question Bank derived it (`AttemptServingQuestionSnapshot`, closed, no key).
 */
export interface LearnerAttemptQuestion {
  /**
   * 1-based position in the attempt (the BFF-supplied order, D-W9-6; at most 120 = Σ questionCount of the KPSS v1 ExamVersion).
   */
  position: number;
  snapshot: AttemptServingQuestionSnapshot1;
}
/**
 * The question as Assessment (Spring) serves it inside an attempt: the learner-safe content pinned by its content hash plus the attempt metadata (question id, publish sequence, release policy — whether post-answer feedback may later be released from the secure plane). CLOSED at every level; no answer-key, rubric or correctness field.
 */
export interface AttemptServingQuestionSnapshot1 {
  questionVersionId: QuestionBankLowerUuid3;
  questionId: QuestionBankLowerUuid3;
  /**
   * The gapless per-question publish sequence.
   */
  publishSequence: number;
  contentHash: QuestionBankSha256Hex2;
  subject: QuestionBankSubject;
  stem: string;
  /**
   * The stored option order {id, text} (see LearnerQuestionArtifact.options).
   *
   * @minItems 2
   * @maxItems 11
   */
  options: QuestionBankPublishedOption[];
  difficulty: 'kolay' | 'orta' | 'zor' | null;
  /**
   * @maxItems 50
   */
  conceptIds: QuestionBankLowerUuid3[];
  rationaleReleasePolicy: QuestionBankRationaleReleasePolicy;
}
/**
 * The learner's own current selection for one question of the attempt (`attempt_answer`). Never a correctness marker.
 */
export interface LearnerAttemptResponse {
  questionVersionId: QuestionBankLowerUuid23;
  /**
   * The selected option id (one of the snapshot's option ids, lowercase canonical UUID), or `null` = left blank on purpose.
   */
  selectedOptionId: string | null;
}
/**
 * The graded tally of one Question Bank subject of a submitted attempt (T6).
 */
export interface LearnerResultSection {
  subject: QuestionBankSubject1;
  /**
   * Questions answered with the keyed option.
   */
  rightCount: number;
  /**
   * Questions answered with another option.
   */
  wrongCount: number;
  /**
   * Questions left blank.
   */
  blankCount: number;
  /**
   * `rightCount - wrongCount / wrongAnswersPerDeduction` of the pinned scoring policy, exact at scale 2, as a JSON number with at most two decimals.
   */
  net: number;
}
/**
 * One section of a stored result (`result_section`): a Spring attempt section (keyed by its Question Bank subject, `NOT_APPLICABLE`) or a migrated legacy subject result (keyed by the legacy `subject_id` verbatim, `MAPPED` / `UNMAPPED`).
 */
export interface HistoricalResultSection {
  /**
   * The section key: the Question Bank subject wire value (Spring attempt) or the legacy `exam_subject_results.subject_id` verbatim (baseline; VARCHAR(128)).
   */
  sectionKey: string;
  /**
   * The Curriculum v1 subject the legacy id resolved to (lowercase canonical UUID) when `MAPPED`, else `null`.
   */
  curriculumSubjectId: string | null;
  mappingStatus: AssessmentSectionMappingStatus;
  /**
   * Right answers (legacy `correct`, SMALLINT).
   */
  rightCount: number;
  /**
   * Wrong answers (legacy `wrong`, SMALLINT).
   */
  wrongCount: number;
  /**
   * Blank answers (legacy `blank`, SMALLINT).
   */
  blankCount: number;
  /**
   * The net (NUMERIC(5,2)) as a JSON number with at most two decimals: the legacy recorded value for a baseline result (never recomputed), the graded value for a Spring attempt.
   */
  net: number;
}
/**
 * The graded tally of one Question Bank subject of the attempt (T6).
 */
export interface AssessmentAttemptCompletedSection {
  subject: QuestionBankSubject2;
  /**
   * Questions of the subject graded CORRECT.
   */
  correct: number;
  /**
   * Questions of the subject graded WRONG.
   */
  wrong: number;
  /**
   * Questions of the subject graded BLANK.
   */
  blank: number;
  /**
   * `correct - wrong / wrongAnswersPerDeduction` of the pinned scoring policy, exact at scale 2, as a JSON number with at most two decimals.
   */
  net: number;
}
/**
 * One graded attempt question: its pinned question version and outcome ONLY (T6 payload bound). No selected option, no key, no content hash, no concept ids.
 */
export interface AssessmentAttemptCompletedQuestion {
  questionVersionId: QuestionBankLowerUuid24;
  outcome: AssessmentAttemptOutcome;
}
/**
 * One user of the baseline user set with the FULL exam set (possibly empty) and the source watermark, read in the same snapshot. No Preparation key.
 */
export interface HistoricalBaselineUser {
  /**
   * The user (`exams.user_id` / `exams_stream.user_id`).
   */
  userId: string;
  /**
   * `exams_stream.last_sequence` of the user, read in the SAME snapshot as the exams (0 when absent): the set-replace watermark of the consumer (re-running at an unchanged watermark writes nothing).
   */
  watermark: number;
  /**
   * Every live `exams` row of the user (unique by `id`; producer order `date`, `createdAt`, `id`; a consumer keys exams by `id`). `[]` for a user whose exams were all deleted. Unbounded per user (the maximum exams per page is a TBD runbook value, D-W9-13).
   */
  exams: HistoricalBaselineExam[];
}
/**
 * One legacy `exams` row with all of its results: EXACTLY the T7 record members (the canonical hash input, `net` aside, which the hash encodes as a 2-fraction-digit string). Nullability follows the exams DDL.
 */
export interface HistoricalBaselineExam {
  /**
   * `exams.id` (lowercase canonical UUID; = the Spring result id, D-W9-5).
   */
  id: string;
  /**
   * `exams.user_id` (lowercase canonical UUID); equals the enclosing user's id.
   */
  userId: string;
  /**
   * `exams.date` as `YYYY-MM-DD`.
   */
  date: string;
  /**
   * `exams.name` (TEXT NOT NULL), verbatim.
   */
  name: string;
  /**
   * `exams.publisher` verbatim, or `null` when SQL NULL (`""` stays `""`).
   */
  publisher: string | null;
  /**
   * `exams.note` verbatim, or `null` when SQL NULL (`""` stays `""`).
   */
  note: string | null;
  /**
   * `exams.type` (VARCHAR(32) NOT NULL), the legacy string verbatim.
   */
  type: string;
  /**
   * `exams.duration_min` (SMALLINT, NULL or > 0).
   */
  durationMin: number | null;
  /**
   * `exams.total_questions` (SMALLINT, > 0).
   */
  totalQuestions: number;
  /**
   * `exams.created_at`, RFC 3339 UTC with exactly 6 fraction digits and `Z`, formatted in SQL.
   */
  createdAt: string;
  /**
   * `exams.updated_at`, RFC 3339 UTC with exactly 6 fraction digits and `Z`, formatted in SQL.
   */
  updatedAt: string;
  /**
   * Every `exam_subject_results` row of the exam (possibly empty), unique by `subjectId` (the owner's UNIQUE (exam_id, subject_id)), sorted by `subjectId` in ordinal UTF-16 code-unit order (`hasHistoricalResultsBaselineRecordOrder`).
   */
  subjects: HistoricalBaselineSubjectResult[];
  /**
   * Every `exam_topic_results` row of the exam (`[]` when none), unique by `topicId`, sorted by `topicId` in ordinal UTF-16 code-unit order.
   */
  topics: HistoricalBaselineTopicResult[];
}
/**
 * One `exam_subject_results` row: the legacy subject id verbatim, the counts and the RECORDED net. Row id, owner ids and timestamps are not carried.
 */
export interface HistoricalBaselineSubjectResult {
  /**
   * `subject_id` (VARCHAR(128) NOT NULL), verbatim (a Core subject UUID as text; mapped by the consumer through Curriculum v1 `legacy_subject_id`, D-W9-4).
   */
  subjectId: string;
  /**
   * `correct` (SMALLINT, >= 0).
   */
  correct: number;
  /**
   * `wrong` (SMALLINT, >= 0).
   */
  wrong: number;
  /**
   * `blank` (SMALLINT, >= 0).
   */
  blank: number;
  /**
   * `net` (NUMERIC(5,2)) as recorded, a JSON number with at most two decimals (the nearest double of the decimal, e.g. `Number("12.25")`). Never recomputed.
   */
  net: number;
}
/**
 * One `exam_topic_results` row: the legacy topic id verbatim and the counts (the legacy table has no net).
 */
export interface HistoricalBaselineTopicResult {
  /**
   * `topic_id` (VARCHAR(128) NOT NULL), verbatim.
   */
  topicId: string;
  /**
   * `correct_count` (SMALLINT, >= 0).
   */
  correctCount: number;
  /**
   * `wrong_count` (SMALLINT, >= 0).
   */
  wrongCount: number;
  /**
   * `blank_count` (SMALLINT, >= 0).
   */
  blankCount: number;
}
/**
 * Session start parameters inside `hello` (CLOSED). Mode and scope match Game Core (`gameCore.finalizeSession`).
 */
export interface RealtimeGameHelloStart {
  mode: GameCoreGameMode1;
  scope: GameCoreFinalizeScope1;
}
/**
 * The session scope, as stored on the session (`game_sessions.scope`): `karisik` carries no slug, `ders` carries `subjectSlug`, `konu` carries `subjectSlug` and `topicSlug` (the hand-written `GameScope` union). CLOSED.
 */
export interface GameCoreFinalizeScope1 {
  mode: GameCoreScopeMode;
  /**
   * The subject slug (`ders` and `konu` only).
   */
  subjectSlug?: string;
  /**
   * The topic slug (`konu` only).
   */
  topicSlug?: string;
}
/**
 * Client -> server initial handshake to start a new realtime session (D-W12-7). Bearer travels ONLY in `token`, never in the WebSocket URL.
 */
export interface RealtimeGameHelloMessage {
  /**
   * Message type discriminant (`hello`).
   */
  type: 'hello';
  /**
   * Caller bearer JWT verified locally by the Go server via JWKS (§RT14).
   */
  token: string;
  start: RealtimeGameHelloStart1;
}
/**
 * Session start parameters inside `hello` (CLOSED). Mode and scope match Game Core (`gameCore.finalizeSession`).
 */
export interface RealtimeGameHelloStart1 {
  mode: GameCoreGameMode1;
  scope: GameCoreFinalizeScope1;
}
/**
 * Client -> server reconnect handshake to rebind an existing realtime session (D-W12-7, §RT22). Verified `sub` must match the checkpoint's owner.
 */
export interface RealtimeGameResumeMessage {
  /**
   * Message type discriminant (`resume`).
   */
  type: 'resume';
  /**
   * Caller bearer JWT verified locally by the Go server via JWKS (§RT14).
   */
  token: string;
  /**
   * Existing Game Core session id to rebind.
   */
  sessionId: string;
  /**
   * Opaque resume token issued in `welcome`.
   */
  resumeToken: string;
}
/**
 * Client -> server submission for the current question item (D-W12-7). `choiceIndex` is `null` for a timeout.
 */
export interface RealtimeGameAnswerMessage {
  /**
   * Message type discriminant (`answer`).
   */
  type: 'answer';
  /**
   * Session item identifier.
   */
  itemId: string;
  /**
   * Zero-based chosen option index, or `null` for timeout.
   */
  choiceIndex: number | null;
  /**
   * Monotonic client sequence number (>= 0).
   */
  clientSeq: number;
}
/**
 * Client -> server explicit leave notification (D-W12-7).
 */
export interface RealtimeGameLeaveMessage {
  /**
   * Message type discriminant (`leave`).
   */
  type: 'leave';
}
/**
 * Client -> server keepalive ping (D-W12-7).
 */
export interface RealtimeGamePingMessage {
  /**
   * Message type discriminant (`ping`).
   */
  type: 'ping';
}
/**
 * Server -> client handshake acknowledgement (D-W12-7). Never echoes `sub`.
 */
export interface RealtimeGameWelcomeMessage {
  /**
   * Message type discriminant (`welcome`).
   */
  type: 'welcome';
  /**
   * Reserved Game Core session id.
   */
  sessionId: string;
  /**
   * Opaque token required to resume this live session.
   */
  resumeToken: string;
  /**
   * Game Core session expiry timestamp (UTC ISO-8601).
   */
  expiresAt: string;
  /**
   * Total number of items in this session.
   */
  itemCount: number;
}
/**
 * Client-visible question item delivered in `question` (D-W12-7). Carries NO answer key, NO correct index, and NO explanation.
 */
export interface RealtimeGameQuestionItem {
  /**
   * Session item identifier.
   */
  itemId: string;
  /**
   * Optional canonical question identifier.
   */
  questionId?: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  /**
   * @minItems 2
   * @maxItems 11
   */
  options: string[];
  shape: RealtimeGameAnswerShape;
  timeLimitMs: number;
  href: string;
}
/**
 * Server -> client question prompt (D-W12-7). `item` never carries an answer key.
 */
export interface RealtimeGameQuestionMessage {
  /**
   * Message type discriminant (`question`).
   */
  type: 'question';
  /**
   * Zero-based item index within the session.
   */
  index: number;
  item: RealtimeGameQuestionItem1;
}
/**
 * Client-visible question item delivered in `question` (D-W12-7). Carries NO answer key, NO correct index, and NO explanation.
 */
export interface RealtimeGameQuestionItem1 {
  /**
   * Session item identifier.
   */
  itemId: string;
  /**
   * Optional canonical question identifier.
   */
  questionId?: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  /**
   * @minItems 2
   * @maxItems 11
   */
  options: string[];
  shape: RealtimeGameAnswerShape;
  timeLimitMs: number;
  href: string;
}
/**
 * Server -> client advisory feedback for an already-accepted answer (D-W12-7). Never exposes the correct option index/id or explanation; durable score is authoritative only after Game Core finalize (§RT6/§RT23).
 */
export interface RealtimeGameAnswerResultMessage {
  /**
   * Message type discriminant (`answer-result`).
   */
  type: 'answer-result';
  itemId: string;
  verdict: RealtimeGameAnswerVerdict;
  points: number;
  comboAfter: number;
  /**
   * Always `true`: Game Core recomputes authoritative results at finalize.
   */
  advisory: true;
}
/**
 * Server -> client finalization lifecycle update (D-W12-7, §RT23).
 */
export interface RealtimeGameFinalizeStatusMessage {
  /**
   * Message type discriminant (`finalize-status`).
   */
  type: 'finalize-status';
  state: RealtimeGameFinalizeState;
}
/**
 * Server -> client session termination notice (D-W12-7).
 */
export interface RealtimeGameTerminatedMessage {
  /**
   * Message type discriminant (`terminated`).
   */
  type: 'terminated';
  outcome: RealtimeGameTerminationOutcome;
}
/**
 * Server -> client non-fatal or pre-termination error frame (D-W12-7).
 */
export interface RealtimeGameErrorMessage {
  /**
   * Message type discriminant (`error`).
   */
  type: 'error';
  /**
   * Stable machine-readable error code.
   */
  code: string;
  /**
   * Human-readable diagnostic; never contains an answer key.
   */
  message: string;
}
/**
 * Server -> client keepalive response (D-W12-7).
 */
export interface RealtimeGamePongMessage {
  /**
   * Message type discriminant (`pong`).
   */
  type: 'pong';
}
/**
 * SERVER-ONLY session item stored inside `RealtimeGameCheckpoint`. Exempt from the client learner key ban: carries `correctIndex` so a rebound node can compute advisory live feedback.
 */
export interface RealtimeGameServerItem {
  itemId: string;
  questionId?: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  /**
   * @minItems 2
   * @maxItems 11
   */
  options: string[];
  /**
   * SERVER-ONLY zero-based correct option index.
   */
  correctIndex: number;
  shape: RealtimeGameAnswerShape;
  timeLimitMs: number;
  href: string;
}
/**
 * SERVER-ONLY (§RT22 Class C) active-session recovery checkpoint. Never sent to the client and never a durable Game Core result (§RT6). Exempt from the client learner key ban because it carries `userId`, `evidence`, and `items[].correctIndex`.
 */
export interface RealtimeGameCheckpoint {
  /**
   * RFC 4122 UUID string. Plain identifier only — never a cross-context foreign key.
   */
  sessionId: string;
  /**
   * RFC 4122 UUID string. Plain identifier only — never a cross-context foreign key.
   */
  userId: string;
  mode: GameCoreGameMode;
  scope: GameCoreFinalizeScope;
  scopeLabel: string;
  /**
   * Lower-case hex SHA-256 of the opaque resume token.
   */
  resumeTokenHash: string;
  /**
   * ISO-8601 / RFC 3339 timestamp in UTC, e.g. 2026-09-07T12:00:00.000Z.
   */
  expiresAt: string;
  /**
   * ISO-8601 / RFC 3339 timestamp in UTC, e.g. 2026-09-07T12:00:00.000Z.
   */
  checkpointedAt: string;
  currentIndex: number;
  combo: number;
  score: number;
  /**
   * @minItems 1
   * @maxItems 200
   */
  items: RealtimeGameServerItem[];
  evidence: GameCoreFinalizeEvidence;
  status: RealtimeGameCheckpointStatus;
}
/**
 * Closed command request to reserve a realtime-owned session. Never carries `userId` (derived from verified Authorization Bearer, §RT14).
 */
export interface GameCoreReserveRealtimeSessionRequest {
  /**
   * Caller-generated idempotency key (UUID) reused across retries of one accepted `hello`.
   */
  reserveRequestId: string;
  mode: GameCoreGameMode2;
  scope: GameCoreFinalizeScope2;
}
/**
 * The session scope, as stored on the session (`game_sessions.scope`): `karisik` carries no slug, `ders` carries `subjectSlug`, `konu` carries `subjectSlug` and `topicSlug` (the hand-written `GameScope` union). CLOSED.
 */
export interface GameCoreFinalizeScope2 {
  mode: GameCoreScopeMode;
  /**
   * The subject slug (`ders` and `konu` only).
   */
  subjectSlug?: string;
  /**
   * The topic slug (`konu` only).
   */
  topicSlug?: string;
}
/**
 * SERVER-ONLY answer key projection for live advisory grading in `services/realtime-game/`. Never sent to a client; exempt from the learner key ban.
 */
export interface GameCoreReserveRealtimeSessionAnswerKey {
  /**
   * Zero-based index of the correct option.
   */
  correctIndex: number;
}
/**
 * SERVER-ONLY reserved session item returned to `realtime-game`. Answer keys appear ONLY under `serverAnswerKey` (`x-visibility: server-only`); exempt from the learner key ban.
 */
export interface GameCoreReserveRealtimeSessionItem {
  itemId: string;
  questionId?: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  /**
   * @minItems 2
   * @maxItems 11
   */
  options: string[];
  shape: RealtimeGameAnswerShape;
  timeLimitMs: number;
  href: string;
  serverAnswerKey: GameCoreReserveRealtimeSessionAnswerKey1;
}
/**
 * SERVER-ONLY answer key projection for live advisory grading in `services/realtime-game/`. Never sent to a client; exempt from the learner key ban.
 */
export interface GameCoreReserveRealtimeSessionAnswerKey1 {
  /**
   * Zero-based index of the correct option.
   */
  correctIndex: number;
}
/**
 * Session-start projection returned by Game Core on reserve (201 created or 200 idempotent replay). CLOSED.
 */
export interface GameCoreReserveRealtimeSessionResponse {
  /**
   * Reserved `game_sessions.id` (`authority = 'realtime'`).
   */
  sessionId: string;
  /**
   * Session expiry timestamp (UTC ISO-8601).
   */
  expiresAt: string;
  mode: GameCoreGameMode;
  scope: GameCoreFinalizeScope;
  scopeLabel: string;
  /**
   * @minItems 1
   * @maxItems 200
   */
  items: GameCoreReserveRealtimeSessionItem[];
}
/**
 * Typed failure detail for `gameCore.reserveRealtimeSession` v1. CLOSED.
 */
export interface GameCoreReserveRealtimeSessionFailure {
  code: GameCoreReserveRealtimeSessionFailureCode;
  message: string;
}
