package dev.kpssos.platform.account.restriction;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/** A restriction change against a {@code terminated} account, which is final. Fail closed, nothing written. */
public final class AccountRestrictionChangeNotAllowedException extends PlatformException {

  public static final String CODE = "ACCOUNT_RESTRICTION_CHANGE_NOT_ALLOWED";

  public AccountRestrictionChangeNotAllowedException() {
    super(ErrorCategory.CONFLICT, CODE, "the restrictions of this account cannot be changed");
  }
}
