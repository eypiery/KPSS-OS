package dev.kpssos.platform.foundation.outbox;

import dev.kpssos.contracts.generated.EnrichedEventEnvelope;
import dev.kpssos.platform.foundation.error.ValidationException;
import dev.kpssos.platform.foundation.http.RequestContextHolder;
import io.opentelemetry.api.trace.Span;
import io.opentelemetry.api.trace.SpanContext;
import java.time.Instant;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Bridges {@link OutboxEnvelope} and the M9.1 generated
 * {@link EnrichedEventEnvelope} — proving the neutral Java model is consumed directly, not
 * re-declared. Also mints a synthetic <b>foundation canary</b> envelope for tests
 * (NOT a canonical domain event — it has no schema in {@code contracts/schema/}).
 */
public final class NeutralEnvelopes {

  private static final Pattern LINEAGE_ID = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");
  private static final Pattern CONTRACT_VERSION = Pattern.compile("^\\d+\\.\\d+\\.\\d+$");

  private NeutralEnvelopes() {}

  /** Copy an {@link OutboxEnvelope} into the generated neutral type (field-for-field). */
  public static EnrichedEventEnvelope toNeutral(OutboxEnvelope source) {
    EnrichedEventEnvelope neutral = new EnrichedEventEnvelope();
    neutral.setEventId(source.eventId());
    neutral.setType(source.type());
    neutral.setVersion(source.contractVersion());
    neutral.setOccurredAt(source.occurredAt());
    neutral.setTraceId(source.correlationId()); // legacy seed = correlationId for a new producer
    neutral.setProducer(source.producer());
    neutral.setPayload(source.payload());
    neutral.setCorrelationId(source.correlationId());
    neutral.setCausationId(source.causationId());
    neutral.setAggregateType(source.aggregateType());
    neutral.setAggregateId(source.aggregateId());
    neutral.setAggregateVersion(source.aggregateVersion());
    neutral.setTraceparent(source.traceparent());
    neutral.setTracestate(source.tracestate());
    return neutral;
  }

  public static OutboxEnvelope fromNeutral(EnrichedEventEnvelope neutral) {
    return new OutboxEnvelope(
        neutral.getEventId(),
        neutral.getType(),
        neutral.getVersion(),
        neutral.getOccurredAt(),
        neutral.getProducer(),
        neutral.getCorrelationId(),
        neutral.getCausationId(),
        neutral.getAggregateType(),
        neutral.getAggregateId(),
        neutral.getAggregateVersion(),
        neutral.getTraceparent(),
        neutral.getTracestate(),
        neutral.getPayload());
  }

  /**
   * Validate the strict new-producer guarantees (§C9 / event-envelope.v1 EnrichedEventEnvelope
   * required subset). Throws {@link ValidationException} — the relay would otherwise reject
   * the row at its source-authority fence.
   */
  public static void requireStrict(OutboxEnvelope envelope) {
    requireUuid(envelope.eventId(), "eventId");
    requireNonBlank(envelope.type(), "type");
    if (!CONTRACT_VERSION.matcher(nullToEmpty(envelope.contractVersion())).matches()) {
      throw new ValidationException("envelope.contractVersion must be MAJOR.MINOR.PATCH");
    }
    requireNonBlank(envelope.occurredAt(), "occurredAt");
    requireNonBlank(envelope.producer(), "producer");
    requireNonBlank(envelope.aggregateType(), "aggregateType");
    requireNonBlank(envelope.aggregateId(), "aggregateId");
    if (!LINEAGE_ID.matcher(nullToEmpty(envelope.correlationId())).matches()) {
      throw new ValidationException("envelope.correlationId must be a strict LineageId");
    }
    if (envelope.causationId() != null && !LINEAGE_ID.matcher(envelope.causationId()).matches()) {
      throw new ValidationException("envelope.causationId must be a strict LineageId or null");
    }
    if (envelope.eventId().equals(envelope.causationId())
        || envelope.correlationId().equals(envelope.causationId())) {
      throw new ValidationException("envelope.causationId must not equal eventId or correlationId");
    }
  }

  /** A synthetic foundation canary envelope for a disposable test aggregate. */
  public static OutboxEnvelope canary(String aggregateId, Object payload) {
    String correlationId =
        RequestContextHolder.current()
            .map(context -> context.lineage().correlationId())
            .filter(value -> LINEAGE_ID.matcher(value).matches())
            .orElse(UUID.randomUUID().toString());

    String traceparent = null;
    SpanContext spanContext = Span.current().getSpanContext();
    if (spanContext.isValid()) {
      traceparent =
          "00-" + spanContext.getTraceId() + "-" + spanContext.getSpanId() + "-" + spanContext.getTraceFlags().asHex();
    }

    return new OutboxEnvelope(
        UUID.randomUUID().toString(),
        "platform.canary.recorded",
        "1.0.0",
        Instant.now().toString(),
        "kpss-spring-platform",
        correlationId,
        null,
        "platform_canary",
        aggregateId,
        null,
        traceparent,
        null,
        payload);
  }

  private static void requireUuid(String value, String field) {
    try {
      UUID.fromString(value);
    } catch (RuntimeException notUuid) {
      throw new ValidationException("envelope." + field + " must be a UUID");
    }
  }

  private static void requireNonBlank(String value, String field) {
    if (value == null || value.isBlank()) {
      throw new ValidationException("envelope." + field + " is required");
    }
  }

  private static String nullToEmpty(String value) {
    return value == null ? "" : value;
  }
}
