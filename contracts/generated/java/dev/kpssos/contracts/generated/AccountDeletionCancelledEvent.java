/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// EventEnvelope narrowed to the `account.deletion_cancelled` fact, in the strict enriched new-producer shape (M9.2), PLUS a REQUIRED `aggregateVersion`: the account status version the cancellation transition wrote (the same per-account sequence `account.status.changed` carries), so a consumer can order a cancellation against the request (whose `account.deletion_requested` from this producer carries the `aggregateVersion` its request transition wrote, V014) and drop a stale replay. It SHARES its `aggregateVersion` (and its `correlationId`) with the paired `account.status.changed` of the same cancellation: both announce the one transition, so a consumer that dedupes or orders by `aggregateVersion` alone must also key on `type`. The envelope MAJOR is pinned to this contract's x-contract.version (1).
public final class AccountDeletionCancelledEvent {
    // required — Unique event identifier (UUID) for deduplication and idempotency (§C9 event_id).
    private String eventId;
    // required
    private AccountDeletionCancelledEventType type;
    // required
    private String version;
    // required — When the fact happened (committing transaction time), ISO-8601 UTC (§C9 occurred_at).
    private String occurredAt;
    // required — LEGACY single trace/correlation identifier. Retained during the M9.2 deprecation window; the legacy-upgrade rule maps it to correlationId when correlationId is absent. New producers set correlationId directly.
    private String traceId;
    // required — The producing domain / context identity, e.g. "kpss-core" (§C9 producer).
    private String producer;
    // required
    private AccountDeletionCancelledPayload payload;
    // required — New producer — REQUIRED, strict bounded LineageId (§O10). Shared with the `account.status.changed` row of the same cancellation.
    private String correlationId;
    // required, nullable — New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to this event's own `eventId`; NEVER equal to `correlationId` (§O10).
    private String causationId;
    // required — New producer — REQUIRED (§C9 aggregate_type). Always "account" for this event.
    private String aggregateType;
    // required — New producer — REQUIRED (§C9 aggregate_id). The Supabase Auth `sub` (a UUID string) whose deletion request was cancelled.
    private String aggregateId;
    // required — REQUIRED. The account status version written by the cancellation transition (§C9 aggregate_version / §C10 stream_sequence; the same per-account sequence as `account.status.changed`). Equal to the `aggregateVersion` of the paired `account.status.changed` with the same `correlationId`.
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

    public AccountDeletionCancelledEventType getType() {
        return type;
    }

    public void setType(AccountDeletionCancelledEventType type) {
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

    public AccountDeletionCancelledPayload getPayload() {
        return payload;
    }

    public void setPayload(AccountDeletionCancelledPayload payload) {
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
