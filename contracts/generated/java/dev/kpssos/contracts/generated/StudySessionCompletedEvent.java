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
    // required — Unique event identifier (UUID) for deduplication and idempotency.
    private String eventId;
    // required
    private StudySessionCompletedEventType type;
    // required
    private String version;
    // required — When the fact happened (committing transaction time), ISO-8601 UTC.
    private String occurredAt;
    // required — Correlation/trace identifier across service hops (single-field, pre-M9.2).
    private String traceId;
    // required — Producer service identifier, e.g. "kpss-core".
    private String producer;
    // required
    private StudySessionCompletedPayload payload;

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
}
