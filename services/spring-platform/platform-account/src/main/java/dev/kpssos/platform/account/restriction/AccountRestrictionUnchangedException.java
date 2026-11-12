package dev.kpssos.platform.account.restriction;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/**
 * The database refused a restriction change because the restriction is already in the requested state (SQLSTATE
 * {@code AS008}). {@link ChangeAccountRestrictionService} turns this into the idempotent
 * {@link ChangeAccountRestrictionService.Outcome#UNCHANGED}; it never reaches a caller of the service.
 */
public final class AccountRestrictionUnchangedException extends PlatformException {

  public static final String CODE = "ACCOUNT_RESTRICTION_UNCHANGED";

  public AccountRestrictionUnchangedException() {
    super(ErrorCategory.CONFLICT, CODE, "the restriction is already in the requested state");
  }
}
