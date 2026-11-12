package dev.kpssos.platform.account;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/**
 * The requested standing transition is not part of the W2-OWN-1 matrix (decided 2026-11-11 by delegated owner authority),
 * or it is reachable only through a dedicated primitive. Fail closed: nothing was written. The message never names the
 * current standing of the account.
 */
public final class IllegalAccountStandingTransitionException extends PlatformException {

  public static final String CODE = "ACCOUNT_STANDING_TRANSITION_NOT_PERMITTED";

  public IllegalAccountStandingTransitionException() {
    super(ErrorCategory.CONFLICT, CODE, "the requested account standing transition is not permitted");
  }
}
