/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// EventEnvelope narrowed to the `assessment.attempt.completed` fact in the strict enriched new-producer shape (as `assessment.exam.changed` v1: lineage + aggregate identity + a REQUIRED `aggregateVersion`). The envelope MAJOR is pinned to this contract's x-contract.version (1). The envelope stays open (tolerant reader); the payload is closed. Every envelope string is bounded so the whole envelope is bounded.
public final class AssessmentAttemptCompletedEvent {
    // required — Unique event identifier (UUID) for deduplication and idempotency (§C9 event_id).
    private String eventId;
    // required
    private AssessmentAttemptCompletedEventType type;
    // required
    private String version;
    // required — When the fact happened (committing transaction time), ISO-8601 UTC (§C9 occurred_at).
    private String occurredAt;
    // required — Legacy correlation seed, bounded for this new producer (the foundation stamps it equal to `correlationId`).
    private String traceId;
    // required — The producing service identity (Spring Assessment: "kpss-platform-assessment"); bounded so the envelope size is bounded.
    private String producer;
    // required
    private AssessmentAttemptCompletedPayload payload;
    // required — New producer — REQUIRED, strict bounded LineageId (§O10).
    private String correlationId;
    // required, nullable — New producer — REQUIRED key; `null` only at a genuine root (a submit is a root fact). NEVER equal to `eventId` or `correlationId` (§O10).
    private String causationId;
    // required
    private AssessmentAttemptCompletedAggregateType aggregateType;
    // required — New producer — REQUIRED. The attempt id; always equals `payload.attemptId` (a cross-field rule checked by `hasAssessmentAttemptCompletedAggregateIdentity`).
    private String aggregateId;
    // required — REQUIRED. Always 1: completion is the attempt aggregate's first and only fact in v1.
    private long aggregateVersion;
    // optional — M9.2 — W3C Trace Context of the producing span (§C9 trace context / §O4 / §O9). The consumer starts a NEW trace linked to this span; business lineage travels via correlationId/causationId, not one giant trace.
    private String traceparent;
    // optional — M9.2 — opaque W3C `tracestate`, carried through UNCHANGED (§O4).
    private String tracestate;

    public String getEventId() {
        return eventId;
    }

    public void setEventId(String eventId) {
        this.eventId = eventId;
    }

    public AssessmentAttemptCompletedEventType getType() {
        return type;
    }

    public void setType(AssessmentAttemptCompletedEventType type) {
        this.type = type;
    }

    public String getVersion() {
        return version;
    }

    public void setVersion(String version) {
        this.version = version;
    }

    public String getOccurredAt() {
        return occurredAt;
    }

    public void setOccurredAt(String occurredAt) {
        this.occurredAt = occurredAt;
    }

    public String getTraceId() {
        return traceId;
    }

    public void setTraceId(String traceId) {
        this.traceId = traceId;
    }

    public String getProducer() {
        return producer;
    }

    public void setProducer(String producer) {
        this.producer = producer;
    }

    public AssessmentAttemptCompletedPayload getPayload() {
        return payload;
    }

    public void setPayload(AssessmentAttemptCompletedPayload payload) {
        this.payload = payload;
    }

    public String getCorrelationId() {
        return correlationId;
    }

    public void setCorrelationId(String correlationId) {
        this.correlationId = correlationId;
    }

    public String getCausationId() {
        return causationId;
    }

    public void setCausationId(String causationId) {
        this.causationId = causationId;
    }

    public AssessmentAttemptCompletedAggregateType getAggregateType() {
        return aggregateType;
    }

    public void setAggregateType(AssessmentAttemptCompletedAggregateType aggregateType) {
        this.aggregateType = aggregateType;
    }

    public String getAggregateId() {
        return aggregateId;
    }

    public void setAggregateId(String aggregateId) {
        this.aggregateId = aggregateId;
    }

    public long getAggregateVersion() {
        return aggregateVersion;
    }

    public void setAggregateVersion(long aggregateVersion) {
        this.aggregateVersion = aggregateVersion;
    }

    public String getTraceparent() {
        return traceparent;
    }

    public void setTraceparent(String traceparent) {
        this.traceparent = traceparent;
    }

    public String getTracestate() {
        return tracestate;
    }

    public void setTracestate(String tracestate) {
        this.tracestate = tracestate;
    }
}
