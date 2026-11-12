package dev.kpssos.platform.account.deletion;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/**
 * A deletion request against an account whose current standing does not permit one. Under the
 * W2-OWN-1 matrix (decided 2026-11-11 by delegated owner authority) a deletion may be requested from
 * {@code active} or {@code suspended} only; a {@code terminated} account is final. Fail closed,
 * nothing written. The message never names which standing the account is in.
 */
public final class AccountDeletionRequestNotAllowedException extends PlatformException {

  public static final String CODE = "ACCOUNT_DELETION_REQUEST_NOT_ALLOWED";

  public AccountDeletionRequestNotAllowedException() {
    super(ErrorCategory.CONFLICT, CODE, "an account deletion request is not allowed for this account");
  }
}
