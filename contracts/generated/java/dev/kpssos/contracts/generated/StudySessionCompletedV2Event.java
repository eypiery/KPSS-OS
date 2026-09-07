/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The strict enriched-producer shape for `study.session.completed` v2. Structurally composed over the tolerant `EventEnvelope` base (the neutral IR flattens a single-level `allOf` over a flat object; it does not recurse into `EnrichedEventEnvelope`'s own `allOf`), then every strict new-producer guarantee is restated here directly — exactly the subset `EnrichedEventEnvelope` promotes to `required`: a strict `LineageId` `correlationId`, an explicit `causationId` key (nullable at a genuine root), and `aggregateType` + `aggregateId`. `aggregateVersion` stays optional (no ordered stream). The envelope MAJOR is pinned to this contract's x-contract.version (2).
public final class StudySessionCompletedV2Event {
    // required — Unique event identifier (UUID) for deduplication and idempotency (§C9 event_id).
    private String eventId;
    // required
    private StudySessionCompletedV2EventType type;
    // required
    private String version;
    // required — When the fact happened (committing transaction time), ISO-8601 UTC (§C9 occurred_at).
    private String occurredAt;
    // required — LEGACY single trace/correlation identifier. Retained during the M9.2 deprecation window; the legacy-upgrade rule maps it to correlationId when correlationId is absent. New producers set correlationId directly.
    private String traceId;
    // required — The producing domain / context identity, e.g. "kpss-core" (§C9 producer).
    private String producer;
    // required
    private StudySessionCompletedV2Payload payload;
    // required — M9.3 new producer — REQUIRED, strict bounded LineageId (§O10). No legacy `traceId` fallback for a new producer.
    private String correlationId;
    // required, nullable — M9.3 new producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
    private String causationId;
    // required — M9.3 new producer — REQUIRED (§C9 aggregate_type). Always "study_session" for this event.
    private String aggregateType;
    // required — M9.3 new producer — REQUIRED (§C9 aggregate_id). The `study_sessions` row id (a UUID string).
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

    public StudySessionCompletedV2EventType getType() {
        return type;
    }

    public void setType(StudySessionCompletedV2EventType type) {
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

    public StudySessionCompletedV2Payload getPayload() {
        return payload;
    }

    public void setPayload(StudySessionCompletedV2Payload payload) {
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
