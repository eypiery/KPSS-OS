package dev.kpssos.platform.account.deletion;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/**
 * The database refused the supplied deletion grace window ({@code AS007}): it is missing or outside 1..365 days. Since
 * W2-OWN-5 (decided 2026-11-11 by delegated owner authority) the window is the validated configuration value
 * {@link dev.kpssos.platform.account.AccountDeletionGracePeriod} (default 30 days), which cannot hold such a value, so
 * this is a defence-in-depth refusal of the V015 primitives: nothing was written. Staff termination does not depend on
 * the window.
 */
public final class AccountDeletionGracePolicyUndefinedException extends PlatformException {

  public static final String CODE = "ACCOUNT_DELETION_GRACE_POLICY_UNDEFINED";

  public AccountDeletionGracePolicyUndefinedException() {
    super(ErrorCategory.UNAVAILABLE, CODE, "no valid deletion grace window was supplied");
  }
}
