package dev.kpssos.platform.account.shadow;

import java.time.Instant;
import java.util.UUID;

/**
 * A keyset position over the backbone's {@code (published_at, event_id)} ordering (§J13 — no
 * {@code OFFSET}). {@link #START} is "before the first row".
 *
 * <p>The cursor is a within-drain scan optimisation only; it is NOT the durability boundary.
 * A restart resets to {@link #START} and re-scans — the durable {@code account_registration_receipt}
 * makes re-processing a safe no-op (at-least-once + durable idempotency).
 */
public record BackboneCursor(Instant publishedAt, UUID eventId) {

  public static final BackboneCursor START = new BackboneCursor(Instant.EPOCH, new UUID(0L, 0L));

  public BackboneCursor {
    if (publishedAt == null || eventId == null) {
      throw new IllegalArgumentException("BackboneCursor requires publishedAt and eventId");
    }
  }

  public static BackboneCursor after(BackboneMessage message) {
    return new BackboneCursor(message.publishedAt(), UUID.fromString(message.eventId()));
  }
}
