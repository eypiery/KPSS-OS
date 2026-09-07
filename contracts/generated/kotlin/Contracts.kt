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
