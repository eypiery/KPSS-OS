package dev.kpssos.platform.foundation.error;

import org.springframework.http.HttpStatus;

/**
 * The bounded foundation error taxonomy (§O6 {@code error.category} / §O13). Compatible in
 * spirit and wire shape with the Node services' {@code ServiceError} codes
 * ({@code BAD_REQUEST} / {@code UNAUTHORIZED} / {@code FORBIDDEN} / {@code NOT_FOUND} /
 * {@code CONFLICT} / {@code INTERNAL_ERROR}).
 *
 * <p>This enum is a closed set on purpose — it is the low-cardinality {@code error.category}
 * dimension for metrics and the log envelope. A new category is a deliberate taxonomy change.
 */
public enum ErrorCategory {
  /** Malformed / invalid request the caller can fix. Not an SLI error (§O13). */
  VALIDATION("BAD_REQUEST", HttpStatus.BAD_REQUEST),
  /** No / invalid credential. Not an SLI error (§O13). */
  UNAUTHENTICATED("UNAUTHORIZED", HttpStatus.UNAUTHORIZED),
  /** Authenticated but not allowed (deny-by-default, resource-owner mismatch). Not an SLI error. */
  FORBIDDEN("FORBIDDEN", HttpStatus.FORBIDDEN),
  /** Resource does not exist or is not visible to this principal. */
  NOT_FOUND("NOT_FOUND", HttpStatus.NOT_FOUND),
  /** State conflict (optimistic concurrency, duplicate). */
  CONFLICT("CONFLICT", HttpStatus.CONFLICT),
  /** Same Idempotency-Key replayed with a conflicting semantic operation — fail closed. */
  IDEMPOTENCY_CONFLICT("IDEMPOTENCY_KEY_CONFLICT", HttpStatus.CONFLICT),
  /** A dependency the request needs is not usable right now (DB down, migration pending). */
  UNAVAILABLE("SERVICE_UNAVAILABLE", HttpStatus.SERVICE_UNAVAILABLE),
  /** An unexpected server fault. The only category whose detail is never client-facing. */
  INTERNAL("INTERNAL_ERROR", HttpStatus.INTERNAL_SERVER_ERROR);

  private final String stableCode;
  private final HttpStatus httpStatus;

  ErrorCategory(String stableCode, HttpStatus httpStatus) {
    this.stableCode = stableCode;
    this.httpStatus = httpStatus;
  }

  /** A stable, machine-readable code — never localized, never a message. */
  public String stableCode() {
    return stableCode;
  }

  public HttpStatus httpStatus() {
    return httpStatus;
  }

  /** Correct auth denials and validation rejections are not SLI errors (§O13). */
  public boolean isServerFault() {
    return this == INTERNAL || this == UNAVAILABLE;
  }
}
