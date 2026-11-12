package dev.kpssos.platform.account.deletion;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/**
 * The deletion grace window does not permit the operation: a cancellation after the window has expired, or a system
 * termination before it has. Fail closed, nothing written.
 */
public final class AccountDeletionGraceWindowException extends PlatformException {

  public enum Reason {
    /** A cancellation was attempted after the grace window expired. */
    EXPIRED("ACCOUNT_DELETION_GRACE_WINDOW_EXPIRED"),
    /** A system termination was attempted before the grace window expired. */
    NOT_EXPIRED("ACCOUNT_DELETION_GRACE_WINDOW_OPEN");

    private final String code;

    Reason(String code) {
      this.code = code;
    }

    public String code() {
      return code;
    }
  }

  private final Reason reason;

  public AccountDeletionGraceWindowException(Reason reason) {
    super(ErrorCategory.CONFLICT, reason.code(), "the deletion grace window does not permit this operation");
    this.reason = reason;
  }

  public Reason reason() {
    return reason;
  }
}
