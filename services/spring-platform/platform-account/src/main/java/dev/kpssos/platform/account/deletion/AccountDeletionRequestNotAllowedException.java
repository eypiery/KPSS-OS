package dev.kpssos.platform.account.deletion;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/**
 * A deletion request against an account whose current standing is not {@code active}. The only
 * accepted rule is {@code active -> pending_deletion}; whether {@code suspended} or
 * {@code terminated} accounts may request deletion is an OPEN owner decision (the standing
 * transition matrix), so they are refused — fail closed, nothing written. The message never
 * names which standing the account is in.
 */
public final class AccountDeletionRequestNotAllowedException extends PlatformException {

  public static final String CODE = "ACCOUNT_DELETION_REQUEST_NOT_ALLOWED";

  public AccountDeletionRequestNotAllowedException() {
    super(ErrorCategory.CONFLICT, CODE, "an account deletion request is not allowed for this account");
  }
}
