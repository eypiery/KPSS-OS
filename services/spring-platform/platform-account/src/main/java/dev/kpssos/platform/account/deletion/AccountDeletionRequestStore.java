package dev.kpssos.platform.account.deletion;

import dev.kpssos.platform.account.AccountStanding;
import java.util.UUID;

/**
 * The persistence port for {@code RequestAccountDeletion}: the database primitive
 * {@code account_lifecycle.request_account_deletion} (V013, widened by V014 to the W2-OWN-1 matrix)
 * performs ONLY {@code active | suspended -> pending_deletion}, with its immutable transition row
 * (actor = the account owner), its {@code account.status.changed (deletion_requested)} outbox row and
 * its {@code account.deletion_requested} outbox row — all in one call, or nothing.
 */
public interface AccountDeletionRequestStore {

  /**
   * @throws dev.kpssos.platform.account.StaleAccountStandingVersionException when {@code expectedVersion}
   *     is not the durable version (or the account has no standing)
   * @throws AccountDeletionRequestNotAllowedException when the current standing is neither {@code active} nor {@code suspended}
   * @throws dev.kpssos.platform.account.AccountGloballyLockedException when the account is under {@code global_lock}
   */
  AccountStanding requestDeletion(UUID userId, long expectedVersion, String reason);
}
