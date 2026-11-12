/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// EventEnvelope narrowed to the KE ContentVersion publication fact, in the strict enriched new-producer shape (M9.2) plus a REQUIRED `aggregateVersion`. The aggregate is ONE artifact: `aggregateId` = the artifact id and `aggregateVersion` = the ContentVersion's `publishSequence` (per artifact: 1, 2, 3, … without gaps). The envelope MAJOR is pinned to this contract's x-contract.version (1).
public final class KeContentVersionPublishedEvent {
    // required — Unique event identifier (UUID) for deduplication and idempotency (§C9 event_id).
    private String eventId;
    // required
    private KeContentVersionPublishedEventType type;
    // required
    private String version;
    // required — When the fact happened (committing transaction time), ISO-8601 UTC (§C9 occurred_at).
    private String occurredAt;
    // required — LEGACY single trace/correlation identifier. Retained during the M9.2 deprecation window; the legacy-upgrade rule maps it to correlationId when correlationId is absent. New producers set correlationId directly.
    private String traceId;
    // required — The producing domain / context identity, e.g. "kpss-core" (§C9 producer).
    private String producer;
    // required
    private KeContentVersionPublishedPayload payload;
    // required — New producer — REQUIRED, strict bounded LineageId (§O10).
    private String correlationId;
    // required, nullable — New producer — REQUIRED key; `null` only at a genuine root (a baseline run). For a `LEGACY_SHADOW` row it is the `eventId` of the legacy mutation fact that published the artifact. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
    private String causationId;
    // required
    private KeContentVersionPublishedAggregateType aggregateType;
    // required — REQUIRED. The artifact id; always equals `payload.artifactId` (a cross-field rule JSON Schema cannot express — the runtime predicates check it).
    private String aggregateId;
    // required — REQUIRED. Always equals `payload.publishSequence`.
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

    public KeContentVersionPublishedEventType getType() {
        return type;
    }

    public void setType(KeContentVersionPublishedEventType type) {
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

    public KeContentVersionPublishedPayload getPayload() {
        return payload;
    }

    public void setPayload(KeContentVersionPublishedPayload payload) {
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

    public KeContentVersionPublishedAggregateType getAggregateType() {
        return aggregateType;
    }

    public void setAggregateType(KeContentVersionPublishedAggregateType aggregateType) {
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
