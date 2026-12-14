package dev.kpssos.platform.assessment.pinning;

import java.time.Instant;
import java.util.Objects;

/**
 * One settled row of {@code platform_event_backbone} of type {@value PublishedQuestionEvent#EVENT_TYPE}, as the
 * pinning reader returns it: the row identity, its append position and the wire envelope text.
 */
public record PinningBackboneMessage(String eventId, String eventType, String envelopeJson, Instant publishedAt, long appendXid) {

  public PinningBackboneMessage {
    Objects.requireNonNull(eventId, "eventId");
    Objects.requireNonNull(eventType, "eventType");
    Objects.requireNonNull(envelopeJson, "envelopeJson");
    Objects.requireNonNull(publishedAt, "publishedAt");
    if (appendXid < 1) throw new IllegalArgumentException("appendXid must be positive");
  }

  /** Never prints the envelope. */
  @Override
  public String toString() {
    return "PinningBackboneMessage[" + eventId + ", xid=" + appendXid + "]";
  }
}
