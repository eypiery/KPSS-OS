package dev.kpssos.platform.foundation.error;

/** 409 — a state conflict (optimistic concurrency, duplicate key). */
public class ConflictException extends PlatformException {
  public ConflictException(String message) {
    super(ErrorCategory.CONFLICT, message);
  }
}
