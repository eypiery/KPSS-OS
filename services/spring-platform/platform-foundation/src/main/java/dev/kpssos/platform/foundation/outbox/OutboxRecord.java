package dev.kpssos.platform.foundation.outbox;

/** One persisted {@code platform_outbox} row as the relay sees it. */
public record OutboxRecord(
    String eventId,
    String eventType,
    String contractVersion,
    String aggregateType,
    String aggregateId,
    OutboxEnvelope envelope,
    String rawEnvelopeJson,
    int attemptCount) {}
