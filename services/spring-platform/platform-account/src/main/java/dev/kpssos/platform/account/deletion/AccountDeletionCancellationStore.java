package dev.kpssos.platform.account.deletion;

import dev.kpssos.platform.account.AccountDeletionGracePeriod;
import dev.kpssos.platform.account.AccountStanding;
import java.util.UUID;

/**
 * The persistence port for {@code CancelAccountDeletion} (W2-OWN-1, decided 2026-11-11 by delegated owner authority): the
 * database primitive {@code account_lifecycle.cancel_account_deletion} (V015, window argument per W2-OWN-5) moves {@code pending_deletion} back to the
 * standing the account had before the request (read from the immutable audit row of that request), inside the grace
 * window, with its own transition row (actor = the account owner), an {@code account.status.changed} row and an
 * {@code account.deletion_cancelled} row sharing one correlation id — all in one call, or nothing.
 */
public interface AccountDeletionCancellationStore {

  /**
   * @throws dev.kpssos.platform.account.StaleAccountStandingVersionException stale version / unknown account
   * @throws AccountDeletionCancellationNotAllowedException not pending, or no restorable prior standing
   * @throws AccountDeletionGraceWindowException the grace window has expired
   * @throws AccountDeletionGracePolicyUndefinedException the database refused the window (outside 1..365 days)
   * @throws dev.kpssos.platform.account.AccountGloballyLockedException the account is under {@code global_lock}
   */
  AccountStanding cancelDeletion(UUID userId, long expectedVersion, String reason, AccountDeletionGracePeriod gracePeriod);
}
