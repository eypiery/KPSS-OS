package dev.kpssos.platform.preparation;

/**
 * The baseline migration found existing state that contradicts what it would write (a different
 * pin, owner, origin or provenance under the same deterministic id; a second baseline for the
 * same tuple; an inconsistent compatibility-map row). It FAILS CLOSED — the batch rolls back and
 * nothing is overwritten; a person must reconcile the conflict.
 */
public final class BaselineConflictException extends RuntimeException {

  public BaselineConflictException(String message) {
    super(message);
  }
}
