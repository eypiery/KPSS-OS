package dev.kpssos.platform.foundation.outbox;

import java.util.Optional;

/**
 * The enriched cross-runtime event envelope (§C9 / M9.2), structurally equivalent to the
 * generated {@code dev.kpssos.contracts.generated.EnrichedEventEnvelope}. The relay never
 * rebuilds these fields — it replays the persisted envelope verbatim.
 *
 * <p>Every synthetic foundation canary envelope carries: a stable {@code eventId}, a
 * {@code contractVersion}, {@code occurredAt}, a {@code producer}, the aggregate identity,
 * {@code correlationId} + {@code causationId}, and W3C trace context when a span is active.
 * {@code aggregateVersion} is present ONLY for a genuinely ordered stream (never fabricated).
 */
public record OutboxEnvelope(
    String eventId,
    String type,
    String contractVersion,
    String occurredAt,
    String producer,
    String correlationId,
    String causationId,
    String aggregateType,
    String aggregateId,
    Long aggregateVersion,
    String traceparent,
    String tracestate,
    Object payload) {

  public Optional<Long> aggregateVersionOpt() {
    return Optional.ofNullable(aggregateVersion);
  }
}
