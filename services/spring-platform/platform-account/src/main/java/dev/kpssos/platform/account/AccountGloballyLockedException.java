package dev.kpssos.platform.account;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/**
 * The account carries the {@code global_lock} restriction (W2-OWN-2, decided 2026-11-11 by delegated owner authority): every
 * authenticated action of the account is refused, including the self-service lifecycle commands this context executes.
 */
public final class AccountGloballyLockedException extends PlatformException {

  public static final String CODE = "ACCOUNT_GLOBALLY_LOCKED";

  public AccountGloballyLockedException() {
    super(ErrorCategory.FORBIDDEN, CODE, "the account is locked");
  }
}
