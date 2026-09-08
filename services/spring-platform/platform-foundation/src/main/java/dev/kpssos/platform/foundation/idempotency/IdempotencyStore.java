package dev.kpssos.platform.foundation.idempotency;

/**
 * A minimal reusable Idempotency-Key store/port. The product choice stays open — a durable
 * PostgreSQL implementation is provided for the local foundation. NO permanent
 * platform-global business idempotency table is required before a business context exists.
 */
public interface IdempotencyStore {

  /**
   * Reserve the key for this operation, or report a replay / in-progress / conflict.
   * A fingerprint mismatch throws {@code IdempotencyConflictException} (fail closed).
   */
  IdempotencyOutcome begin(IdempotencyKey key, String operation, RequestFingerprint fingerprint);

  /** Record the terminal result for a key reserved by {@link #begin} (Kind.NEW). */
  void complete(IdempotencyKey key, String operation, int status, String body);
}
