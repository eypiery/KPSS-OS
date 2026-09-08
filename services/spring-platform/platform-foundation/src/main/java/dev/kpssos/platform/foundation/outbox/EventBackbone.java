package dev.kpssos.platform.foundation.outbox;

/**
 * The narrow event-transport boundary (§J30 — product open). The relay depends only on
 * this; no hosted broker product is locked. For the local Wave-1 foundation a disposable
 * local-PostgreSQL persistent adapter satisfies it.
 *
 * <p>Contract: {@link #publish} is idempotent by {@code eventId}. A retry of the same
 * {@code eventId} with byte-equivalent content returns {@link PublishOutcome#ALREADY_PRESENT};
 * a retry of the same {@code eventId} with DIFFERENT content fails closed
 * ({@link BackbonePublishConflictException}). The backbone never rematerializes event
 * identity — the relay hands it the persisted envelope.
 */
public interface EventBackbone {

  PublishOutcome publish(OutboxEnvelope envelope);

  enum PublishOutcome {
    PUBLISHED,
    ALREADY_PRESENT
  }
}
