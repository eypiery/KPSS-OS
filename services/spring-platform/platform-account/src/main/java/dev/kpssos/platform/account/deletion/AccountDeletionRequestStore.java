package dev.kpssos.platform.account.deletion;

import dev.kpssos.platform.account.AccountStanding;
import java.util.UUID;

/**
 * The persistence port for the narrow {@code RequestAccountDeletion} rule (Wave 2 gap S2): the
 * database primitive {@code account_lifecycle.request_account_deletion} (V013) performs ONLY
 * {@code active -> pending_deletion}, with its immutable transition row, its
 * {@code account.status.changed (deletion_requested)} outbox row and its
 * {@code account.deletion_requested} outbox row — all in one call, or nothing.
 */
public interface AccountDeletionRequestStore {

  /**
   * @throws dev.kpssos.platform.account.StaleAccountStandingVersionException when {@code expectedVersion}
   *     is not the durable version (or the account has no standing)
   * @throws AccountDeletionRequestNotAllowedException when the current standing is not {@code active}
   */
  AccountStanding requestDeletion(UUID userId, long expectedVersion, String reason);
}
