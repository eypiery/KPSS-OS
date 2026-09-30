package dev.kpssos.platform.preparation;

/**
 * A selected-pointer assignment was refused (fail closed). One exception, one message for BOTH
 * "no such Preparation" and "a Preparation owned by someone else", so a caller cannot probe
 * whether another user's Preparation id exists.
 */
public final class SelectionRejectedException extends RuntimeException {

  public SelectionRejectedException() {
    super("the selection was rejected: no such Preparation owned by this user");
  }
}
