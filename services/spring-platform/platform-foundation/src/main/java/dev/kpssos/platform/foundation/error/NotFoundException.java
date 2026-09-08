package dev.kpssos.platform.foundation.error;

/** 404 — the resource does not exist or is not visible to this principal. */
public class NotFoundException extends PlatformException {
  public NotFoundException(String message) {
    super(ErrorCategory.NOT_FOUND, message);
  }
}
