package dev.kpssos.platform.foundation.idempotency;

import dev.kpssos.platform.foundation.error.ValidationException;
import java.util.regex.Pattern;

/**
 * A parsed, bounded {@code Idempotency-Key} header value. Format: 1..255 printable ASCII
 * characters, no whitespace. This is NOT a promise of global exactly-once — it is a
 * request-scoped replay/​conflict primitive (§VERSIONING "NOT versioned here").
 */
public record IdempotencyKey(String value) {

  public static final String HEADER = "Idempotency-Key";
  private static final Pattern VALID = Pattern.compile("^[!-~]{1,255}$");

  public IdempotencyKey {
    if (value == null || !VALID.matcher(value).matches()) {
      throw new ValidationException("Idempotency-Key must be 1..255 printable characters with no whitespace");
    }
  }

  public static IdempotencyKey parse(String rawHeader) {
    if (rawHeader == null) {
      throw new ValidationException("Idempotency-Key header is required for this operation");
    }
    return new IdempotencyKey(rawHeader.trim());
  }
}
