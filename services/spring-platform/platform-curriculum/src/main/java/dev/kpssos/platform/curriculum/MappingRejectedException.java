package dev.kpssos.platform.curriculum;

/** A mapping submission or review was refused (fail closed) — the message says which precondition failed. */
public final class MappingRejectedException extends RuntimeException {

  public MappingRejectedException(String message) {
    super(message);
  }
}
