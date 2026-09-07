/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift.
 */

package dev.kpssos.contracts.generated

data class KpssNeutralContracts (
    val eventEnvelope: EventEnvelope,
    val getDueReviewsSummaryRequest: GetDueReviewsSummaryRequest,
    val getDueReviewsSummaryResponse: GetDueReviewsSummaryResponse,
    val srItem: SrItem,
    val studySessionCompletedEvent: StudySessionCompletedEvent,
    val submitSrReviewRequest: SubmitSrReviewRequest,
    val submitSrReviewResponse: SubmitSrReviewResponse
)

data class EventEnvelope (
    val eventId: String,
    val occurredAt: String,
    val payload: Any?,
    val producer: String,
    val traceId: String,
    val type: String,
    val version: String
)

data class GetDueReviewsSummaryRequest (
    val today: String? = null
)

data class GetDueReviewsSummaryResponse (
    val dueTodayCount: Long,
    val items: List<SrItem>,
    val overdueCount: Long,
    val totalActiveCount: Long
)

data class SrItem (
    val createdAt: String,
    val currentStep: Long,
    val id: String,
    val lapseCount: Long,
    val nextReviewDate: String,
    val refType: SrRefType,
    val status: SrItemStatus,
    val topicId: String? = null,
    val userId: String,
    val wrongAnswerId: String? = null
)

enum class SrRefType {
    Konu,
    Yanlis
}

enum class SrItemStatus {
    Aktif,
    Donduruldu,
    Kalici
}

data class StudySessionCompletedEvent (
    val eventId: String,
    val occurredAt: String,
    val payload: StudySessionCompletedPayload,
    val producer: String,
    val traceId: String,
    val type: StudySessionCompletedEventType,
    val version: String
)

data class StudySessionCompletedPayload (
    val studySessionId: String,
    val subjectId: String,
    val topicId: String? = null,
    val userId: String
)

enum class StudySessionCompletedEventType {
    StudySessionCompleted
}

data class SubmitSrReviewRequest (
    val result: SrReviewResult,
    val srItemId: String
)

enum class SrReviewResult {
    Hatirladim,
    Kismen,
    Unuttum
}

data class SubmitSrReviewResponse (
    val nextReviewDate: String,
    val srItemId: String,
    val statusAfter: SrStatusAfterReview,
    val stepAfter: Long,
    val stepBefore: Long
)

enum class SrStatusAfterReview {
    Aktif,
    Kalici
}
