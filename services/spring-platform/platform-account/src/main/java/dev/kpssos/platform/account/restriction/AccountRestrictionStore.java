package dev.kpssos.platform.account.restriction;

import dev.kpssos.contracts.generated.AccountRestriction;
import dev.kpssos.contracts.generated.AccountRestrictionChange;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * The persistence port for platform-global restrictions (W2-OWN-2, decided 2026-11-11 by delegated owner authority).
 * Deliberately narrow: one read of the current state, ONE CAS mutation primitive
 * ({@code account_lifecycle.change_account_restriction}, V014: restriction state + immutable audit row + one
 * {@code account.restrictions.changed} outbox row in one call), and the audit history. No generic save, no delete.
 */
public interface AccountRestrictionStore {

  /** The account's restrictions and current version, or empty when the account has no standing row. */
  Optional<AccountRestrictions> current(UUID userId);

  /**
   * @throws dev.kpssos.platform.account.StaleAccountStandingVersionException stale version / unknown account
   * @throws AccountRestrictionChangeNotAllowedException the account is {@code terminated}
   * @throws AccountRestrictionUnchangedException the restriction is already in the requested state
   * @throws dev.kpssos.platform.foundation.error.ForbiddenException the actor is not an active staff principal for the target
   */
  AccountRestrictions change(
      UUID userId, long expectedVersion, AccountRestriction restriction, AccountRestrictionChange change, UUID staffUserId, String reason);

  /** The append-only restriction history, oldest first. */
  List<AccountRestrictionTransition> transitionsFor(UUID userId);
}
