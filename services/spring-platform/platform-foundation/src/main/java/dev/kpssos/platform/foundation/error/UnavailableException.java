package dev.kpssos.platform.foundation.error;

/** 503 — a dependency this request needs is not usable right now (DB down, migration pending). */
public class UnavailableException extends PlatformException {
  public UnavailableException(String message) {
    super(ErrorCategory.UNAVAILABLE, message);
  }
}
