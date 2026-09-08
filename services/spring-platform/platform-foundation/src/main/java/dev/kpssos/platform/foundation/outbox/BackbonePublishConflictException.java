package dev.kpssos.platform.foundation.outbox;

import dev.kpssos.platform.foundation.error.ConflictException;

/**
 * The same {@code eventId} was published before with DIFFERENT content. At-least-once
 * delivery tolerates a duplicate of the SAME event; it must never silently accept a
 * conflicting redefinition of one event id (§MIG "no fabricated lineage").
 */
public class BackbonePublishConflictException extends ConflictException {
  public BackbonePublishConflictException(String eventId) {
    super("backbone already holds event " + eventId + " with different content");
  }
}
