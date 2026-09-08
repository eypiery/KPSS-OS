package dev.kpssos.platform.foundation.error;

import java.util.Map;

/** 400 — a malformed or invalid request. */
public class ValidationException extends PlatformException {
  public ValidationException(String message) {
    super(ErrorCategory.VALIDATION, message);
  }

  public ValidationException(String message, Map<String, Object> details) {
    super(ErrorCategory.VALIDATION, ErrorCategory.VALIDATION.stableCode(), message, details, null);
  }
}
