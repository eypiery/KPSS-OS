package dev.kpssos.platform.account.deletion;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/**
 * A termination against an account that is not in {@code pending_deletion}. Under the W2-OWN-1 matrix (decided 2026-11-11
 * by delegated owner authority) {@code terminated} is reachable ONLY from {@code pending_deletion}; there is no direct
 * termination of an {@code active} or {@code suspended} account. Fail closed, nothing written.
 */
public final class AccountTerminationNotAllowedException extends PlatformException {

  public static final String CODE = "ACCOUNT_TERMINATION_NOT_ALLOWED";

  public AccountTerminationNotAllowedException() {
    super(ErrorCategory.CONFLICT, CODE, "the account cannot be terminated");
  }
}
