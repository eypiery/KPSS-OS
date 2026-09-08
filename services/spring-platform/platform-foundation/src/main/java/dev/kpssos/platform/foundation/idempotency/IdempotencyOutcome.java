package dev.kpssos.platform.foundation.idempotency;

/**
 * The result of {@link IdempotencyStore#begin}:
 *
 * <ul>
 *   <li>{@link Kind#NEW} — this caller reserved the key; proceed and then call
 *       {@code complete(...)};
 *   <li>{@link Kind#REPLAY} — a completed result already exists for this key + fingerprint;
 *       return {@code storedStatus} / {@code storedBody} without re-executing;
 *   <li>{@link Kind#IN_PROGRESS} — another request holds this key right now; the caller
 *       returns 409 rather than double-executing.
 * </ul>
 *
 * <p>A fingerprint mismatch never appears here — it throws {@code IdempotencyConflictException}.
 */
public record IdempotencyOutcome(Kind kind, Integer storedStatus, String storedBody) {

  public enum Kind {
    NEW,
    REPLAY,
    IN_PROGRESS
  }

  public static IdempotencyOutcome fresh() {
    return new IdempotencyOutcome(Kind.NEW, null, null);
  }

  public static IdempotencyOutcome replay(int status, String body) {
    return new IdempotencyOutcome(Kind.REPLAY, status, body);
  }

  public static IdempotencyOutcome inProgress() {
    return new IdempotencyOutcome(Kind.IN_PROGRESS, null, null);
  }
}
