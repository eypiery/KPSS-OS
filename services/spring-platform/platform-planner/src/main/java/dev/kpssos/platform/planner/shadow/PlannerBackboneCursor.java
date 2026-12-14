package dev.kpssos.platform.planner.shadow;

import java.util.Objects;
import java.util.UUID;

/**
 * W8-F — a scan position over the backbone's {@code (append_xid, event_id)} ROW pair (the W7-F {@code
 * LearningBackboneCursor} / Knowledge Engine {@code KeBackboneCursor} precedent): {@code append_xid} identifies the
 * inserting backbone TRANSACTION and {@code event_id} is the strict intra-transaction tie-breaker. {@link #START} is
 * "before the first row".
 *
 * <p>An in-memory scan optimisation, never the durability boundary: the durable boundary is each learner's V020 apply
 * cursor ({@code applied_sequence}) plus the receipts. A restart resets to {@link #START} and re-scans; facts at or below
 * a learner's applied sequence are then redeliveries (receipted) or snapshot-covered, never applied twice.
 */
public record PlannerBackboneCursor(long appendXid, UUID eventId) {

  private static final UUID NIL_EVENT_ID = new UUID(0L, 0L);

  public static final PlannerBackboneCursor START = new PlannerBackboneCursor(0L, NIL_EVENT_ID);

  public PlannerBackboneCursor {
    if (appendXid < 0) {
      throw new IllegalArgumentException("appendXid must not be negative");
    }
    Objects.requireNonNull(eventId, "eventId");
  }

  public static PlannerBackboneCursor at(long appendXid, UUID eventId) {
    return new PlannerBackboneCursor(appendXid, eventId);
  }
}
