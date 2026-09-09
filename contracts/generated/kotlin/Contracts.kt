/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated

// Tolerant-reader envelope shape. Accepts a legacy (pre-M9.2) 7-field envelope AND an enriched one. The generic `version` accepts any MAJOR.MINOR.PATCH; a concrete event contract pins its envelope MAJOR to its own x-contract.version (see events/*.json). Every M9.2 field is optional here; a new producer emits EnrichedEventEnvelope.
data class EventEnvelope(
    val eventId: String, // required
    val type: String, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: Any?, // required
    val correlationId: String? = null, // optional
    val causationId: String? = null, // optional, nullable
    val aggregateType: String? = null, // optional
    val aggregateId: String? = null, // optional
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// The §C9 canonical envelope as emitted by a NEW producer (M9.2 target). Adds the always-present M9.2 lineage + aggregate identity on top of EventEnvelope. `aggregateVersion` stays optional — present only for a genuinely ordered stream (§C10). `causationId` is a required key but may be null (a genuine root).
data class EnrichedEventEnvelope(
    val eventId: String, // required
    val type: String, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: Any?, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

data class SrItem(
    val id: String, // required
    val userId: String, // required
    val refType: SrRefType, // required
    val topicId: String? = null, // optional, nullable
    val wrongAnswerId: String? = null, // optional, nullable
    val currentStep: Long, // required
    val nextReviewDate: String, // required
    val status: SrItemStatus, // required
    val lapseCount: Long, // required
    val createdAt: String // required
)

// Whether the item tracks a topic (konu) or a wrong answer (yanlis).
enum class SrRefType(val wireValue: String) {
    Konu("konu"),
    Yanlis("yanlis");

    companion object {
        fun fromWire(value: String): SrRefType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown SrRefType wire value: $value")
    }
}

// Ladder step in days.
// allowed values: 1, 3, 7, 14, 30
object SrStep {
    val ALLOWED: LongArray = longArrayOf(1, 3, 7, 14, 30)
    fun isValid(value: Long): Boolean = ALLOWED.any { it == value }
}

// aktif = active, kalici = graduated/permanent, donduruldu = frozen.
enum class SrItemStatus(val wireValue: String) {
    Aktif("aktif"),
    Kalici("kalici"),
    Donduruldu("donduruldu");

    companion object {
        fun fromWire(value: String): SrItemStatus =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown SrItemStatus wire value: $value")
    }
}

// The current application-level standing of one account, keyed by the Supabase Auth `sub`. The minimum semantically-complete standing fact: who the account is and whether it is allowed to operate. Carries no credentials, no profile data, no Knowledge Engine role (`profiles.ke_role` stays outside this context — §FTA6 / §M12.1), and no email.
data class AccountStanding(
    val userId: String, // required
    val standing: AccountStandingState // required
)

// The canonical account-standing state machine values (PLATFORM_ARCHITECTURE §FTA6, MIGRATION_ROADMAP §M12.1). These are exact wire literals and MUST NOT be renamed or extended in v1: `active` = the account operates normally; `suspended` = a platform-global suspension (an admin action; §M12.3); `pending_deletion` = a `RequestAccountDeletion` has been accepted and the deletion tombstone is set (§M12.1 / §M40.1) — the owner-by-owner deletion workflow (§FTA35 / §M40) runs separately and is NOT part of W2-A; `terminated` = the deletion workflow has finalized / tombstoned the account (§FTA35). The concrete transition rules, cancellation semantics, and who may terminate directly are Account Lifecycle domain rules that W2-A does NOT lock (§M12.4).
enum class AccountStandingState(val wireValue: String) {
    Active("active"),
    Suspended("suspended"),
    PendingDeletion("pending_deletion"),
    Terminated("terminated");

    companion object {
        fun fromWire(value: String): AccountStandingState =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountStandingState wire value: $value")
    }
}

// EventEnvelope narrowed to the study.session.completed fact. The envelope MAJOR is pinned to this contract's x-contract.version (1); MINOR/PATCH may still evolve within major 1.
data class StudySessionCompletedEvent(
    val eventId: String, // required
    val type: StudySessionCompletedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: StudySessionCompletedPayload, // required
    val correlationId: String? = null, // optional
    val causationId: String? = null, // optional, nullable
    val aggregateType: String? = null, // optional
    val aggregateId: String? = null, // optional
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract.
enum class StudySessionCompletedEventType(val wireValue: String) {
    StudySessionCompleted("study.session.completed");

    companion object {
        fun fromWire(value: String): StudySessionCompletedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown StudySessionCompletedEventType wire value: $value")
    }
}

// Bounded payload: stable identifiers only (§C9.1). Field shape matches the trigger's jsonb_build_object exactly.
data class StudySessionCompletedPayload(
    val studySessionId: String, // required
    val userId: String, // required
    val subjectId: String, // required
    val topicId: String? // required, nullable
)

// The strict enriched-producer shape for `study.session.completed` v2. Structurally composed over the tolerant `EventEnvelope` base (the neutral IR flattens a single-level `allOf` over a flat object; it does not recurse into `EnrichedEventEnvelope`'s own `allOf`), then every strict new-producer guarantee is restated here directly — exactly the subset `EnrichedEventEnvelope` promotes to `required`: a strict `LineageId` `correlationId`, an explicit `causationId` key (nullable at a genuine root), and `aggregateType` + `aggregateId`. `aggregateVersion` stays optional (no ordered stream). The envelope MAJOR is pinned to this contract's x-contract.version (2).
data class StudySessionCompletedV2Event(
    val eventId: String, // required
    val type: StudySessionCompletedV2EventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: StudySessionCompletedV2Payload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract. The semantic event TYPE does not change across payload MAJOR versions (§C12.1) — it is exactly `study.session.completed`, identical to v1.
enum class StudySessionCompletedV2EventType(val wireValue: String) {
    StudySessionCompleted("study.session.completed");

    companion object {
        fun fromWire(value: String): StudySessionCompletedV2EventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown StudySessionCompletedV2EventType wire value: $value")
    }
}

// Bounded payload: stable identifiers only (§C9.1). Field NAMES are unchanged from v1 (`subjectId` / `topicId`, matching the live Progress HTTP/service contract); the VALUE domain is the breaking change — `subjectId` / `topicId` are canonical `@kpss/curriculum` string keys, and `topicId` is REQUIRED non-null.
data class StudySessionCompletedV2Payload(
    val studySessionId: String, // required
    val userId: String, // required
    val subjectId: String, // required
    val topicId: String // required
)

// EventEnvelope narrowed to the `account.registered` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit. `aggregateVersion` stays optional. The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class AccountRegisteredEvent(
    val eventId: String, // required
    val type: AccountRegisteredEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: AccountRegisteredPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (MIGRATION_ROADMAP §M12.2 exact wire name).
enum class AccountRegisteredEventType(val wireValue: String) {
    AccountRegistered("account.registered");

    companion object {
        fun fromWire(value: String): AccountRegisteredEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountRegisteredEventType wire value: $value")
    }
}

// Bounded payload: stable identifiers only (§C9.1). The registration time is the envelope `occurredAt`.
data class AccountRegisteredPayload(
    val userId: String // required
)

// EventEnvelope narrowed to the `account.status.changed` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion`. Account standing is a genuinely ordered per-account stream (§C10 / §FTA41), so `aggregateVersion` is the authoritative ordering signal — a downstream security projection uses it for ordering, idempotency (already-applied version → no-op), and stale-event rejection (a lower `aggregateVersion` after a higher one is dropped). This is the §FTA41 'status version'; it reuses the canonical envelope `aggregateVersion` / `stream_sequence` primitive, not a new field. The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class AccountStatusChangedEvent(
    val eventId: String, // required
    val type: AccountStatusChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: AccountStatusChangedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (PLATFORM_ARCHITECTURE §FTA6 / MIGRATION_ROADMAP §M12.1 exact wire name).
enum class AccountStatusChangedEventType(val wireValue: String) {
    AccountStatusChanged("account.status.changed");

    companion object {
        fun fromWire(value: String): AccountStatusChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountStatusChangedEventType wire value: $value")
    }
}

// Bounded payload (§C9.1): sufficient for a downstream local account-standing security projection to update WITHOUT a synchronous Account Lifecycle lookup (§FTA6). Carries only canonical standing semantics. `standing` is the account's state AFTER this transition (a projection sets its local state to exactly this value); `change` is the canonical §FTA6 discriminator for which transition occurred. `change` and `standing` are not cross-validated by this contract — the concrete transition matrix is an Account Lifecycle domain rule W2-A does not lock (§M12.4).
data class AccountStatusChangedPayload(
    val userId: String, // required
    val standing: AccountStandingState, // required
    val change: AccountStatusChange // required
)

// The exact §FTA6 discriminator set for `account.status.changed` — the kinds of standing transition a security projection distinguishes. Exact wire literals; MUST NOT be renamed or extended in v1. `deletion_requested` here is the projection-facing discriminator for the transition into `pending_deletion`; the dedicated `account.deletion_requested` event (which also triggers the §M40 deletion workflow and is the migration deletion tombstone) is a separate contract.
enum class AccountStatusChange(val wireValue: String) {
    Suspended("suspended"),
    Reactivated("reactivated"),
    DeletionRequested("deletion_requested"),
    Terminated("terminated");

    companion object {
        fun fromWire(value: String): AccountStatusChange =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountStatusChange wire value: $value")
    }
}

// EventEnvelope narrowed to the `account.deletion_requested` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit. `aggregateVersion` stays optional. The envelope MAJOR is pinned to this contract's x-contract.version (1). This event carries no completion, purge, or identity-deletion field by design — it cannot masquerade as a finished deletion.
data class AccountDeletionRequestedEvent(
    val eventId: String, // required
    val type: AccountDeletionRequestedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: AccountDeletionRequestedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (MIGRATION_ROADMAP §M40.1 / PLATFORM_ARCHITECTURE §FTA35 exact wire name). It is `account.deletion_requested` — a REQUEST — never `account.deletion_completed` / `account.deleted` / `account.terminated`.
enum class AccountDeletionRequestedEventType(val wireValue: String) {
    AccountDeletionRequested("account.deletion_requested");

    companion object {
        fun fromWire(value: String): AccountDeletionRequestedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountDeletionRequestedEventType wire value: $value")
    }
}

// Bounded payload: stable identifiers only (§C9.1). The request-acceptance time is the envelope `occurredAt`. Deliberately minimal: no field asserts that data was deleted, that the identity was removed, or that the workflow completed — the account is in `pending_deletion`, and only that.
data class AccountDeletionRequestedPayload(
    val userId: String // required
)

data class SubmitSrReviewRequest(
    val srItemId: String, // required
    val result: SrReviewResult // required
)

data class SubmitSrReviewResponse(
    val srItemId: String, // required
    val stepBefore: Long, // required
    val stepAfter: Long, // required
    val statusAfter: SrStatusAfterReview, // required
    val nextReviewDate: String // required
)

// unuttum = forgot, kismen = partial, hatirladim = recalled.
enum class SrReviewResult(val wireValue: String) {
    Unuttum("unuttum"),
    Kismen("kismen"),
    Hatirladim("hatirladim");

    companion object {
        fun fromWire(value: String): SrReviewResult =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown SrReviewResult wire value: $value")
    }
}

// Item status after applying the review (a review never freezes an item).
enum class SrStatusAfterReview(val wireValue: String) {
    Aktif("aktif"),
    Kalici("kalici");

    companion object {
        fun fromWire(value: String): SrStatusAfterReview =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown SrStatusAfterReview wire value: $value")
    }
}

// The command result: the account's `standing` after the request is accepted (expected to be `pending_deletion`), echoed for read-your-writes (§R6). Accepting the request does NOT mean any data was deleted or that the deletion workflow finished.
data class RequestAccountDeletionResponse(
    val userId: String, // required
    val standing: AccountStandingState // required
)

// The account to suspend. Carries no credential, no admin-role string, and no Supabase-specific storage detail — only the target identity.
data class SuspendAccountRequest(
    val userId: String // required
)

// The command result: the target account's `standing` after suspension (expected to be `suspended`), echoed for read-your-writes (§R6).
data class SuspendAccountResponse(
    val userId: String, // required
    val standing: AccountStandingState // required
)

// The account to reactivate. Carries no credential, no admin-role string, and no Supabase-specific storage detail — only the target identity.
data class ReactivateAccountRequest(
    val userId: String // required
)

// The command result: the target account's `standing` after reactivation (expected to be `active`), echoed for read-your-writes (§R6).
data class ReactivateAccountResponse(
    val userId: String, // required
    val standing: AccountStandingState // required
)

// Query parameters. `today` defaults to the server's current date when omitted.
data class GetDueReviewsSummaryRequest(
    val today: String? = null // optional
)

data class GetDueReviewsSummaryResponse(
    val dueTodayCount: Long, // required
    val overdueCount: Long, // required
    val totalActiveCount: Long, // required
    val items: List<SrItem> // required
)
