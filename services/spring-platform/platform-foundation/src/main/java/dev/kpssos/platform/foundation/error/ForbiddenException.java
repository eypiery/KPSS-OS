package dev.kpssos.platform.foundation.error;

/**
 * 403 — the principal is authenticated but the deny-by-default policy did not grant this
 * action (including a resource-owner mismatch). The message never distinguishes "unknown
 * resource" from "not yours" and never contains a credential value.
 */
public class ForbiddenException extends PlatformException {
  public ForbiddenException(String message) {
    super(ErrorCategory.FORBIDDEN, message);
  }
}
