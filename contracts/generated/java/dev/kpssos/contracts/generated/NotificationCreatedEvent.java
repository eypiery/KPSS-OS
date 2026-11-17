/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// EventEnvelope narrowed to the `notification.created` fact in the strict enriched new-producer shape (M9.2). The envelope MAJOR is pinned to this contract's x-contract.version (1). The envelope stays open (tolerant reader); the payload is closed.
public final class NotificationCreatedEvent {
    // required — Unique event identifier (UUID) for deduplication and idempotency (§C9 event_id).
    private String eventId;
    // required
    private NotificationCreatedEventType type;
    // required
    private String version;
    // required — When the fact happened (committing transaction time), ISO-8601 UTC (§C9 occurred_at).
    private String occurredAt;
    // required — Legacy correlation seed, bounded for this new producer (the producer stamps it equal to `correlationId`).
    private String traceId;
    // required — The producing service identity (Social: "kpss-social-api"); bounded so the envelope size is bounded.
    private String producer;
    // required
    private NotificationCreatedPayload payload;
    // required — New producer — REQUIRED, strict bounded LineageId (§O10).
    private String correlationId;
    // required, nullable — New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to `eventId` or `correlationId` (§O10).
    private String causationId;
    // required
    private NotificationCreatedAggregateType aggregateType;
    // required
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

    public NotificationCreatedEventType getType() {
        return type;
    }

    public void setType(NotificationCreatedEventType type) {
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

    public NotificationCreatedPayload getPayload() {
        return payload;
    }

    public void setPayload(NotificationCreatedPayload payload) {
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

    public NotificationCreatedAggregateType getAggregateType() {
        return aggregateType;
    }

    public void setAggregateType(NotificationCreatedAggregateType aggregateType) {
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
