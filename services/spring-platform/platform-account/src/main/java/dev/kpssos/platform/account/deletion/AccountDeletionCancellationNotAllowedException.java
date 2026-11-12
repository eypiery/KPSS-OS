package dev.kpssos.platform.account.deletion;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/**
 * A cancellation against an account that has no cancellable deletion request: it is not in {@code pending_deletion}
 * (and the last transition was not already this cancellation), it is {@code terminated}, or the standing before the
 * request is not an audited {@code active} / {@code suspended} one. Fail closed, nothing written. The message never names
 * the standing of the account.
 */
public final class AccountDeletionCancellationNotAllowedException extends PlatformException {

  public static final String CODE = "ACCOUNT_DELETION_CANCELLATION_NOT_ALLOWED";

  public AccountDeletionCancellationNotAllowedException() {
    super(ErrorCategory.CONFLICT, CODE, "there is no cancellable deletion request for this account");
  }
}
