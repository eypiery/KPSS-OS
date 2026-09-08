package dev.kpssos.platform.foundation.error;

/** 401 — no credential, or a credential that failed verification. Fail closed. */
public class UnauthenticatedException extends PlatformException {
  public UnauthenticatedException(String message) {
    super(ErrorCategory.UNAUTHENTICATED, message);
  }
}
