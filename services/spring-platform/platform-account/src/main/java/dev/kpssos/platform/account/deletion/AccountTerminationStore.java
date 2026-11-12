package dev.kpssos.platform.account.deletion;

import dev.kpssos.platform.account.AccountDeletionGracePeriod;
import dev.kpssos.platform.account.AccountStanding;
import java.util.List;
import java.util.UUID;

/**
 * The persistence port for termination (W2-OWN-1, decided 2026-11-11 by delegated owner authority):
 * {@code pending_deletion -> terminated} only, through two primitives (system: V015, staff: V014), each one audited
 * transition row plus one {@code account.status.changed (terminated)} row in one call. The system path takes the
 * validated grace window (W2-OWN-5, default 30 days) and the database re-checks it.
 */
public interface AccountTerminationStore {

  /**
   * The system path, once the grace window has expired (actor {@code system}), measured from the audited request time.
   *
   * @throws dev.kpssos.platform.account.StaleAccountStandingVersionException stale version / unknown account
   * @throws AccountTerminationNotAllowedException not pending
   * @throws AccountDeletionGraceWindowException the grace window has not expired
   * @throws AccountDeletionGracePolicyUndefinedException the database refused the window (outside 1..365 days)
   */
  AccountStanding terminateExpired(UUID userId, long expectedVersion, String reason, AccountDeletionGracePeriod gracePeriod);

  /**
   * The explicit staff path (actor {@code staff:<sub>}); the database re-checks the staff allow-list and refuses a staff
   * principal acting on its own account.
   *
   * @throws dev.kpssos.platform.foundation.error.ForbiddenException the actor is not an active staff principal for the target
   * @throws dev.kpssos.platform.account.StaleAccountStandingVersionException stale version / unknown account
   * @throws AccountTerminationNotAllowedException not pending
   */
  AccountStanding terminateByStaff(UUID userId, long expectedVersion, UUID staffUserId, String reason);

  /** Accounts in {@code pending_deletion} whose grace window has expired, oldest request first. */
  List<UUID> expiredPendingDeletions(AccountDeletionGracePeriod gracePeriod, int limit);
}
