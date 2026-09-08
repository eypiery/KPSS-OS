package dev.kpssos.platform.foundation.worker;

/**
 * Fail-closed enqueue conflict: the same {@code (workType, dedupeKey)} was already used
 * with a different {@code workVersion} or a semantically different payload — the caller's
 * intent diverged.
 */
public class WorkIdempotencyConflictException extends WorkStateException {

  public enum ConflictField {
    WORK_VERSION,
    PAYLOAD
  }

  private final ConflictField conflictField;

  public WorkIdempotencyConflictException(String message, ConflictField conflictField) {
    super(message);
    this.conflictField = conflictField;
  }

  public ConflictField conflictField() {
    return conflictField;
  }
}
