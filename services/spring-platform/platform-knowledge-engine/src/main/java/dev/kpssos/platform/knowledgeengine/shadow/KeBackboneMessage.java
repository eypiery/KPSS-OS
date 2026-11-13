package dev.kpssos.platform.knowledgeengine.shadow;

import java.time.Instant;
import java.util.UUID;

/**
 * One raw row of {@code platform_event_backbone} carrying a Core legacy mutation fact. Strings on purpose: the strict
 * W5-C parser ({@code LegacyMutationFact.parse}) is the single place the envelope is read. {@code envelopeJson} is the
 * row's {@code canonical_envelope} (the RFC 8785 text the Core relay wrote); {@code publishedAt} is observability only,
 * never an ordering key.
 */
public record KeBackboneMessage(String eventId, String eventType, String envelopeJson, Instant publishedAt, long appendXid) {

  /** The scan position just past this row. */
  public KeBackboneCursor position() {
    return KeBackboneCursor.at(appendXid, UUID.fromString(eventId));
  }
}
