package dev.kpssos.platform.foundation.error;

import java.util.Map;

/**
 * Base of the foundation error hierarchy. Carries a bounded {@link ErrorCategory}, a stable
 * machine code and a <b>safe</b> message (no secrets, no stack, no SQL bind values, no
 * business payload). {@code details} is an optional small map of already-safe key/values.
 *
 * <p>The Node parity: this is the Spring equivalent of {@code @kpss/contracts} {@code ServiceError}.
 */
public class PlatformException extends RuntimeException {

  private final ErrorCategory category;
  private final String code;
  private final transient Map<String, Object> details;

  public PlatformException(ErrorCategory category, String message) {
    this(category, category.stableCode(), message, Map.of(), null);
  }

  public PlatformException(ErrorCategory category, String code, String message) {
    this(category, code, message, Map.of(), null);
  }

  public PlatformException(
      ErrorCategory category, String code, String message, Map<String, Object> details, Throwable cause) {
    super(message, cause);
    this.category = category;
    this.code = code == null ? category.stableCode() : code;
    this.details = details == null ? Map.of() : Map.copyOf(details);
  }

  public ErrorCategory category() {
    return category;
  }

  public String code() {
    return code;
  }

  public Map<String, Object> details() {
    return details;
  }
}
