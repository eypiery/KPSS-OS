package dev.kpssos.platform.learning.shadow;

import java.time.Instant;
import java.util.UUID;

/**
 * One raw row of {@code platform_event_backbone} carrying one of the five {@code learning_fact_stream} facts (T4).
 * Strings on purpose: {@link LearningFactEnvelopeValidator} is the single place the envelope is read. {@code
 * envelopeJson} is the row's {@code canonical_envelope}; {@code publishedAt} is observability only, never an ordering
 * key.
 */
public record LearningBackboneMessage(String eventId, String eventType, String envelopeJson, Instant publishedAt, long appendXid) {

  /** The scan position just past this row. */
  public LearningBackboneCursor position() {
    return LearningBackboneCursor.at(appendXid, UUID.fromString(eventId));
  }
}
