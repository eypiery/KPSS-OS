package dev.kpssos.platform.assessment.pinning;

/**
 * The supplier could not reach its source (for the production supplier: the Question Bank database is unreachable, a
 * connection could not be obtained, the session was terminated or a query timed out). This is an INFRASTRUCTURE error,
 * not a content fault: the pinning consumer lets it propagate without an incident and without a halt, nothing of the
 * event is pinned, the cursor stays before its transaction, and the driving lifecycle retries later (decision S-3,
 * WAVE9_EXECUTION_BRIEF §2.1 T5 halts only on a mismatch or an unconfigured secure reader).
 *
 * <p>The message carries the failing class name only, never content, a key or a URL.
 */
public final class PinnableQuestionSupplierUnavailableException extends RuntimeException {

  public PinnableQuestionSupplierUnavailableException(String message, Throwable cause) {
    super(message, cause);
  }
}
