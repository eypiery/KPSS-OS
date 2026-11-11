/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The strict enriched-producer shape for `assessment.exam.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner exams stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
public final class AssessmentExamChangedEvent {
    // required — Unique event identifier (UUID) for deduplication and idempotency (§C9 event_id).
    private String eventId;
    // required
    private AssessmentExamChangedEventType type;
    // required
    private String version;
    // required — When the fact happened (committing transaction time), ISO-8601 UTC (§C9 occurred_at).
    private String occurredAt;
    // required — LEGACY single trace/correlation identifier. Retained during the M9.2 deprecation window; the legacy-upgrade rule maps it to correlationId when correlationId is absent. New producers set correlationId directly.
    private String traceId;
    // required — The producing domain / context identity, e.g. "kpss-core" (§C9 producer).
    private String producer;
    // required
    private AssessmentExamState payload;
    // required — New producer — REQUIRED, strict bounded LineageId (§O10). All events of one exams write (one per changed exam) share one correlationId.
    private String correlationId;
    // required, nullable — New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
    private String causationId;
    // required
    private AssessmentExamChangedAggregateType aggregateType;
    // required — New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The owning learner's user id (a UUID) — the stream key. It always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the producer materializer and the relay fence assert it); the exam itself is identified by `payload.examId`.
    private String aggregateId;
    // required — REQUIRED (§C9 aggregate_version / §C10 stream_sequence — the same signal). The learner exams stream sequence assigned by the producer in the same local transaction as the write: the first committed changed exam of a learner is 1, every further committed changed exam is exactly the previous value + 1 (a write changing n exams allocates n consecutive values), and a rolled-back write consumes nothing. A consumer MUST use it for ordering, idempotency (a value <= last applied is a duplicate) and gap detection (a value > last applied + 1 is a GAP — see the event description; this event is NOT safe to apply across a gap).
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

    public AssessmentExamChangedEventType getType() {
        return type;
    }

    public void setType(AssessmentExamChangedEventType type) {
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

    public AssessmentExamState getPayload() {
        return payload;
    }

    public void setPayload(AssessmentExamState payload) {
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

    public AssessmentExamChangedAggregateType getAggregateType() {
        return aggregateType;
    }

    public void setAggregateType(AssessmentExamChangedAggregateType aggregateType) {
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
