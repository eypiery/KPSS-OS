package dev.kpssos.platform.foundation.error;

import java.util.Map;

/**
 * 409 — the same {@code Idempotency-Key} was replayed with a semantically different
 * operation (a different request fingerprint). Fail closed: the caller's intent diverged.
 * This is NOT a promise of global exactly-once (§VERSIONING "NOT versioned here").
 */
public class IdempotencyConflictException extends PlatformException {
  public IdempotencyConflictException(String message) {
    super(ErrorCategory.IDEMPOTENCY_CONFLICT, ErrorCategory.IDEMPOTENCY_CONFLICT.stableCode(), message, Map.of(), null);
  }
}
