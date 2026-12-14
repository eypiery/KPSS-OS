package dev.kpssos.platform.assessment.pinning;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * One {@code assessment.pin_incident} row (V021: {@code event_id} NOT NULL, {@code question_version_id} nullable, {@code
 * code} an upper-case token, {@code detail} 1..2000 characters). {@code questionVersionId} is null when the failure has
 * no version identity (an unparseable envelope, an oversized backbone transaction). {@code detail} is a fixed, bounded
 * sentence: never question content, never an answer key.
 */
public record PinIncident(UUID id, UUID questionVersionId, String eventId, PinningIncidentCode code, String detail, Instant raisedAt) {

  public static final int MAX_DETAIL = 500;

  public PinIncident {
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(eventId, "eventId");
    Objects.requireNonNull(code, "code");
    Objects.requireNonNull(detail, "detail");
    Objects.requireNonNull(raisedAt, "raisedAt");
    if (detail.isBlank()) detail = code.name();
    if (detail.length() > MAX_DETAIL) detail = detail.substring(0, MAX_DETAIL);
  }
}
