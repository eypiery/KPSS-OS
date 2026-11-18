package dev.kpssos.platform.learning.shadow;

import java.util.Objects;
import java.util.UUID;

/**
 * A scan position over the backbone's {@code (append_xid, event_id)} ROW pair (the Knowledge Engine {@code
 * KeBackboneCursor} precedent): {@code append_xid} identifies the inserting backbone TRANSACTION and {@code event_id} is
 * the strict intra-transaction tie-breaker. {@link #START} is "before the first row".
 *
 * <p>An in-memory scan optimisation, never the durability boundary: the durable boundary is each learner's V019 apply
 * cursor ({@code applied_sequence}) plus the receipts. A restart resets to {@link #START} and re-scans; facts at or below
 * a learner's applied sequence are then redeliveries (receipted) or snapshot-covered, never applied twice.
 */
public record LearningBackboneCursor(long appendXid, UUID eventId) {

  private static final UUID NIL_EVENT_ID = new UUID(0L, 0L);

  public static final LearningBackboneCursor START = new LearningBackboneCursor(0L, NIL_EVENT_ID);

  public LearningBackboneCursor {
    if (appendXid < 0) {
      throw new IllegalArgumentException("appendXid must not be negative");
    }
    Objects.requireNonNull(eventId, "eventId");
  }

  public static LearningBackboneCursor at(long appendXid, UUID eventId) {
    return new LearningBackboneCursor(appendXid, eventId);
  }
}
