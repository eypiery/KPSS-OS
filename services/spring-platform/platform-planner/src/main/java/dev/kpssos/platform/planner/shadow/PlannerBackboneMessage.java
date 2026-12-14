package dev.kpssos.platform.planner.shadow;

import java.time.Instant;
import java.util.UUID;

/**
 * W8-F — one raw row of {@code platform_event_backbone} carrying one of the two {@code learner_planner_facts} facts
 * (T4). Strings on purpose: {@link PlannerFactEnvelopeValidator} is the single place the envelope is read. {@code
 * envelopeJson} is the row's {@code canonical_envelope}; {@code publishedAt} is observability only, never an ordering key.
 */
public record PlannerBackboneMessage(String eventId, String eventType, String envelopeJson, Instant publishedAt, long appendXid) {

  /** The scan position just past this row. */
  public PlannerBackboneCursor position() {
    return PlannerBackboneCursor.at(appendXid, UUID.fromString(eventId));
  }
}
