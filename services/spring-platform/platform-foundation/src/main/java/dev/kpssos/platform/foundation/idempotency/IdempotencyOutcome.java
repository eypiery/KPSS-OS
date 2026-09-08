package dev.kpssos.platform.foundation.idempotency;

/**
 * The result of {@link IdempotencyStore#begin}:
 *
 * <ul>
 *   <li>{@link Kind#NEW} — this caller reserved a fresh key; it owns the reservation
 *       ({@link #reservationToken()}) and must call {@code complete(...)} with that token.
 *   <li>{@link Kind#RECLAIMED} — a previous holder's reservation had expired (or was a
 *       legacy row with no owner); this caller atomically took it over with a new
 *       {@link #reservationToken()}. Same obligation as {@code NEW}.
 *   <li>{@link Kind#REPLAY} — a completed result already exists for this key + fingerprint;
 *       return {@code storedStatus} / {@code storedBody} without re-executing.
 *   <li>{@link Kind#IN_PROGRESS} — another request holds an <b>unexpired</b> reservation
 *       right now; the caller returns 409 rather than double-executing.
 * </ul>
 *
 * <p>A fingerprint mismatch never appears here — it throws {@code IdempotencyConflictException}.
 */
public record IdempotencyOutcome(
    Kind kind, String reservationToken, Integer storedStatus, String storedBody) {

  public enum Kind {
    NEW,
    RECLAIMED,
    REPLAY,
    IN_PROGRESS
  }

  /** The caller now owns the reservation and must {@code complete(...)} with its token. */
  public boolean isOwner() {
    return kind == Kind.NEW || kind == Kind.RECLAIMED;
  }

  public static IdempotencyOutcome fresh(String reservationToken) {
    return new IdempotencyOutcome(Kind.NEW, reservationToken, null, null);
  }

  public static IdempotencyOutcome reclaimed(String reservationToken) {
    return new IdempotencyOutcome(Kind.RECLAIMED, reservationToken, null, null);
  }

  public static IdempotencyOutcome replay(int status, String body) {
    return new IdempotencyOutcome(Kind.REPLAY, null, status, body);
  }

  public static IdempotencyOutcome inProgress() {
    return new IdempotencyOutcome(Kind.IN_PROGRESS, null, null, null);
  }
}
