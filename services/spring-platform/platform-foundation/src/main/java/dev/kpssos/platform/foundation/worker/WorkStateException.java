package dev.kpssos.platform.foundation.worker;

/**
 * Fail-closed: an invalid state transition, or a LOST / fenced / EXPIRED lease used to ACK
 * / fail / renew. {@link WorkIdempotencyConflictException} extends this so existing
 * {@code instanceof} guards still catch it.
 */
public class WorkStateException extends RuntimeException {
  public WorkStateException(String message) {
    super(message);
  }
}
