/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Canonical cross-runtime domain-event envelope (Wave-1 compatibility shape). The generic `version` accepts any MAJOR.MINOR.PATCH; a concrete event contract pins its envelope MAJOR to its own x-contract.version (see events/*.json).
public final class EventEnvelope {
    // required — Unique event identifier (UUID) for deduplication and idempotency.
    private String eventId;
    // required — Dot-separated event type, e.g. "study.session.completed".
    private String type;
    // required — Contract version of this event type, MAJOR.MINOR.PATCH.
    private String version;
    // required — When the fact happened (committing transaction time), ISO-8601 UTC.
    private String occurredAt;
    // required — Correlation/trace identifier across service hops (single-field, pre-M9.2).
    private String traceId;
    // required — Producer service identifier, e.g. "kpss-core".
    private String producer;
    // required — Domain payload. The generic slot; concrete event contracts narrow this.
    private Object payload;

    public String getEventId() {
        return eventId;
    }

    public void setEventId(String eventId) {
        this.eventId = eventId;
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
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

    public Object getPayload() {
        return payload;
    }

    public void setPayload(Object payload) {
        this.payload = payload;
    }
}
