package dev.kpssos.platform.foundation.idempotency;

/**
 * A minimal reusable Idempotency-Key store/port. The product choice stays open — a durable
 * PostgreSQL implementation is provided for the local foundation. NO permanent
 * platform-global business idempotency table is required before a business context exists.
 *
 * <p>A {@code begin(...)} that returns {@link IdempotencyOutcome#isOwner()} hands the caller
 * a durable, finitely-expiring <b>reservation token</b> (§M9.6 R6). {@code complete(...)}
 * requires that exact token — a foreign or stale execution can never finish another's
 * reservation, and a crashed reservation becomes reclaimable after its lease expires.
 */
public interface IdempotencyStore {

  /**
   * Reserve the key for this operation, or report a replay / in-progress / conflict. On a
   * fresh key ({@code NEW}) or an expired/abandoned one ({@code RECLAIMED}) the returned
   * outcome carries the reservation token. A fingerprint mismatch throws
   * {@code IdempotencyConflictException} (fail closed).
   */
  IdempotencyOutcome begin(IdempotencyKey key, String operation, RequestFingerprint fingerprint);

  /**
   * Record the terminal result for a reservation this caller owns. {@code reservationToken}
   * MUST be the one from {@link #begin}. Fails closed ({@code IdempotencyConflictException})
   * for a stale token, an expired reservation, or a duplicate completion whose stored
   * status/body differs.
   */
  void complete(IdempotencyKey key, String operation, String reservationToken, int status, String body);
}
