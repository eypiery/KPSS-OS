package dev.kpssos.platform.knowledgeengine.shadow;

import java.util.UUID;

/**
 * One {@code knowledge_engine.knowledge_engine_apply_cursor} row: the stream's base (the completed backfill run and its
 * watermark), the last applied global stream sequence, and whether the stream is active or halted on an incident.
 */
public record KeShadowCursor(
    String consumerName,
    String streamKey,
    String baseRunKey,
    long baseWatermark,
    long appliedSequence,
    UUID lastEventId,
    String status,
    UUID haltedIncidentId,
    long appliedCount,
    long unresolvedActorCount,
    int rebaseCount) {

  public static final String ACTIVE = "active";
  public static final String HALTED = "halted";

  public boolean halted() {
    return HALTED.equals(status);
  }
}
