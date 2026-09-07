/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// EventEnvelope narrowed to the study.session.completed fact. The envelope MAJOR is pinned to this contract's x-contract.version (1); MINOR/PATCH may still evolve within major 1.
public final class StudySessionCompletedEvent {
    // required — Unique event identifier (UUID) for deduplication and idempotency (§C9 event_id).
    private String eventId;
    // required
    private StudySessionCompletedEventType type;
    // required
    private String version;
    // required — When the fact happened (committing transaction time), ISO-8601 UTC (§C9 occurred_at).
    private String occurredAt;
    // required — LEGACY single trace/correlation identifier. Retained during the M9.2 deprecation window; the legacy-upgrade rule maps it to correlationId when correlationId is absent. New producers set correlationId directly.
    private String traceId;
    // required — The producing domain / context identity, e.g. "kpss-core" (§C9 producer).
    private String producer;
    // required
    private StudySessionCompletedPayload payload;
    // optional — M9.2 — the root logical operation this event belongs to (§C9 correlation_id / §O10). Minted at the root, propagated UNCHANGED. TOLERANT domain: for an un-upgraded legacy event this is absent, and the legacy-upgrade rule copies `traceId` here VERBATIM (any non-empty string). A NEW producer emits a strict LineageId — see EnrichedEventEnvelope.
    private String correlationId;
    // optional, nullable — M9.2 — the immediate causal parent (§C9 causation_id / §O10): the command/event/job id that directly caused this event. `null` at a genuine root or for an un-upgraded legacy event. NEVER equal to this event's own eventId; NEVER equal to correlationId.
    private String causationId;
    // optional — M9.2 — the kind of aggregate the fact is about (§C9 aggregate_type), promoted from domain_outbox.aggregate_type, e.g. "study_session". Plain identifier; no DB table/FK semantics.
    private String aggregateType;
    // optional — M9.2 — the specific aggregate instance (§C9 aggregate_id), promoted from domain_outbox.aggregate_id. The ordering / partition key for an ordered stream (§C10). Plain identifier only.
    private String aggregateId;
    // optional — M9.2 — producer-assigned monotonic per-aggregate sequence for an ORDERED stream (§C9 aggregate_version, §C10 stream_sequence — the same signal). Present ONLY when the producer has authoritative sequence data for a genuinely ordered stream; ABSENT otherwise (no current KPSS-OS stream is authoritatively ordered). NEVER fabricated, NEVER derived from a global row id.
    private Long aggregateVersion;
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

    public StudySessionCompletedEventType getType() {
        return type;
    }

    public void setType(StudySessionCompletedEventType type) {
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

    public StudySessionCompletedPayload getPayload() {
        return payload;
    }

    public void setPayload(StudySessionCompletedPayload payload) {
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

    public String getAggregateType() {
        return aggregateType;
    }

    public void setAggregateType(String aggregateType) {
        this.aggregateType = aggregateType;
    }

    public String getAggregateId() {
        return aggregateId;
    }

    public void setAggregateId(String aggregateId) {
        this.aggregateId = aggregateId;
    }

    public Long getAggregateVersion() {
        return aggregateVersion;
    }

    public void setAggregateVersion(Long aggregateVersion) {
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
