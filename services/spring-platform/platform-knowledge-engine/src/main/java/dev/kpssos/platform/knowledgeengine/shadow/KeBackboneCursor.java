package dev.kpssos.platform.knowledgeengine.shadow;

import java.util.UUID;

/**
 * A scan position over the backbone's {@code (append_xid, event_id)} ROW pair (the Account registration shadow's
 * {@code BackboneCursor} precedent): {@code append_xid} identifies the inserting backbone TRANSACTION and
 * {@code event_id} is the strict intra-transaction tie-breaker. {@link #START} is "before the first row".
 *
 * <p>It is an in-memory scan optimisation, never the durability boundary: the durable boundary is the V018 apply cursor
 * ({@code applied_sequence}) plus the receipts. A restart resets to {@link #START} and re-scans; facts at or below the
 * applied sequence are then redeliveries (receipted) or snapshot-covered, never applied twice.
 */
public record KeBackboneCursor(long appendXid, UUID eventId) {

  private static final UUID NIL_EVENT_ID = new UUID(0L, 0L);

  public static final KeBackboneCursor START = new KeBackboneCursor(0L, NIL_EVENT_ID);

  public KeBackboneCursor {
    if (appendXid < 0) {
      throw new IllegalArgumentException("appendXid must not be negative");
    }
    if (eventId == null) {
      throw new IllegalArgumentException("eventId must not be null");
    }
  }

  public static KeBackboneCursor at(long appendXid, UUID eventId) {
    return new KeBackboneCursor(appendXid, eventId);
  }
}
