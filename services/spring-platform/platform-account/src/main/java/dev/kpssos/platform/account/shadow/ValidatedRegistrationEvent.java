package dev.kpssos.platform.account.shadow;

import java.time.Instant;
import java.util.UUID;

/**
 * A strictly-validated {@code account.registered} event the shadow consumer may act on. The
 * canonical user key is the Supabase Auth {@code sub} ({@code aggregateId} == {@code
 * payload.userId}); it is a plain UUID value, never a foreign key.
 */
public record ValidatedRegistrationEvent(
    UUID eventId,
    UUID userId,
    String correlationId,
    String causationId,
    Instant occurredAt,
    String traceparent,
    String tracestate) {

  public ValidatedRegistrationEvent {
    if (eventId == null || userId == null || correlationId == null || occurredAt == null) {
      throw new IllegalArgumentException("ValidatedRegistrationEvent requires eventId, userId, correlationId, occurredAt");
    }
  }
}
