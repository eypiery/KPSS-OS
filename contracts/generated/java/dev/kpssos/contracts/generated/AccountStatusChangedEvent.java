/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// EventEnvelope narrowed to the `account.status.changed` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion`. Account standing is a genuinely ordered per-account stream (§C10 / §FTA41), so `aggregateVersion` is the authoritative ordering signal — a downstream security projection uses it for ordering, idempotency (already-applied version → no-op), and stale-event rejection (a lower `aggregateVersion` after a higher one is dropped). This is the §FTA41 'status version'; it reuses the canonical envelope `aggregateVersion` / `stream_sequence` primitive, not a new field. The envelope MAJOR is pinned to this contract's x-contract.version (1).
public final class AccountStatusChangedEvent {
    // required — Unique event identifier (UUID) for deduplication and idempotency (§C9 event_id).
    private String eventId;
    // required
    private AccountStatusChangedEventType type;
    // required
    private String version;
    // required — When the fact happened (committing transaction time), ISO-8601 UTC (§C9 occurred_at).
    private String occurredAt;
    // required — LEGACY single trace/correlation identifier. Retained during the M9.2 deprecation window; the legacy-upgrade rule maps it to correlationId when correlationId is absent. New producers set correlationId directly.
    private String traceId;
    // required — The producing domain / context identity, e.g. "kpss-core" (§C9 producer).
    private String producer;
    // required
    private AccountStatusChangedPayload payload;
    // required — New producer — REQUIRED, strict bounded LineageId (§O10). No legacy `traceId` fallback for a new producer.
    private String correlationId;
    // required, nullable — New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
    private String causationId;
    // required — New producer — REQUIRED (§C9 aggregate_type). Always "account" for this event; the aggregate is the account, identified by the Supabase Auth `sub`.
    private String aggregateType;
    // required — New producer — REQUIRED (§C9 aggregate_id). The Supabase Auth `sub` (a UUID string) whose standing changed.
    private String aggregateId;
    // required — REQUIRED for account.status.changed (§C9 aggregate_version / §C10 stream_sequence — the same signal; §FTA41 'events idempotent by status version'). The monotonic per-account AccountStanding / account-status sequence, assigned by the producer in the same local transaction as the standing write. A downstream security projection MUST use it for ordering, idempotency (a re-delivered already-applied version is a no-op), and stale-event rejection (a lower value after a higher one is dropped). Inherits the canonical envelope `aggregateVersion` constraints (integer, minimum 0); the concrete numbering / storage is Stage 2+ business work and is NOT specified here.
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

    public AccountStatusChangedEventType getType() {
        return type;
    }

    public void setType(AccountStatusChangedEventType type) {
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

    public AccountStatusChangedPayload getPayload() {
        return payload;
    }

    public void setPayload(AccountStatusChangedPayload payload) {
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
