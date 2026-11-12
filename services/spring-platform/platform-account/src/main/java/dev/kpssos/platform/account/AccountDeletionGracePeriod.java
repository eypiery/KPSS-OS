package dev.kpssos.platform.account;

import java.time.Duration;

/**
 * The deletion grace window — owner decision W2-OWN-5 (decided 2026-11-11 by delegated owner authority): 30 days by
 * default, configurable through {@code kpss.platform.account.deletion.grace-period-days}, validated fail-closed. A value
 * outside {@value #MIN_DAYS}..{@value #MAX_DAYS} days cannot be constructed, so an invalid configuration aborts startup
 * instead of silently shortening (or disabling) the window.
 *
 * <p>System termination of a {@code pending_deletion} account happens only after the window has expired; a cancellation
 * by the account owner is accepted only inside it (W2-OWN-1). The window is measured in the database from the immutable
 * audit row of the accepted deletion request, and the V015 primitives re-check the same bounds ({@code AS007}).
 */
public record AccountDeletionGracePeriod(int days) {

  /** The decided default (W2-OWN-5). */
  public static final int DEFAULT_DAYS = 30;
  /** The smallest permitted window. */
  public static final int MIN_DAYS = 1;
  /** The largest permitted window. */
  public static final int MAX_DAYS = 365;

  public AccountDeletionGracePeriod {
    if (days < MIN_DAYS || days > MAX_DAYS) {
      throw new IllegalArgumentException(
          "kpss.platform.account.deletion.grace-period-days must be between "
              + MIN_DAYS
              + " and "
              + MAX_DAYS
              + " days (was "
              + days
              + ")");
    }
  }

  /** The decided 30-day default. */
  public static AccountDeletionGracePeriod standard() {
    return new AccountDeletionGracePeriod(DEFAULT_DAYS);
  }

  public Duration asDuration() {
    return Duration.ofDays(days);
  }
}
