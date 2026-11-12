package dev.kpssos.platform.account.restriction;

import dev.kpssos.contracts.generated.AccountRestriction;
import dev.kpssos.contracts.generated.AccountRestrictionChange;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountStaffAuthority;
import dev.kpssos.platform.account.StaffPrincipals;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import dev.kpssos.platform.foundation.auth.Principal;
import dev.kpssos.platform.foundation.error.NotFoundException;
import dev.kpssos.platform.foundation.error.ValidationException;
import java.util.Objects;
import java.util.UUID;

/**
 * {@code SetAccountRestriction} / {@code ClearAccountRestriction} — owner decision W2-OWN-2 (decided 2026-11-11 by
 * delegated owner authority). The vocabulary is exactly {@code global_lock} and {@code step_up_required}; restrictions are
 * orthogonal to standing (any non-terminated standing may carry any of them), platform-global, audited and versioned on
 * the one per-account status version, and every change emits {@code account.restrictions.changed} v1.
 *
 * <p><b>Authorization.</b> Only an authorized staff / admin principal (a verified user whose {@code sub} is an active staff
 * allow-list entry), never on its own account — refused BEFORE the target is read. The database re-checks it.
 *
 * <p><b>Idempotency.</b> Setting a restriction that is already set (or clearing one that is not) answers
 * {@link Outcome#UNCHANGED} with no write, no audit row and no event — including the loser of a concurrent double change.
 *
 * <p><b>Composition-absent.</b> Not a Spring bean, no route.
 */
public final class ChangeAccountRestrictionService {

  static final String SET_REASON = "account_restriction.set.staff";
  static final String CLEAR_REASON = "account_restriction.cleared.staff";

  public enum Outcome {
    CHANGED,
    UNCHANGED
  }

  public record Result(Outcome outcome, AccountRestrictions restrictions) {}

  private final AccountRestrictionStore store;
  private final AccountStaffAuthority staffAuthority;

  public ChangeAccountRestrictionService(AccountRestrictionStore store, AccountStaffAuthority staffAuthority) {
    this.store = Objects.requireNonNull(store);
    this.staffAuthority = Objects.requireNonNull(staffAuthority);
  }

  public Result set(Principal actor, UUID userId, AccountRestriction restriction) {
    return change(actor, userId, restriction, AccountRestrictionChange.Set);
  }

  public Result clear(Principal actor, UUID userId, AccountRestriction restriction) {
    return change(actor, userId, restriction, AccountRestrictionChange.Cleared);
  }

  private Result change(Principal actor, UUID userId, AccountRestriction restriction, AccountRestrictionChange change) {
    if (userId == null || restriction == null) {
      throw new ValidationException("userId and restriction are required");
    }
    UUID staff = StaffPrincipals.requireStaffActingOnAnother(staffAuthority, actor, userId);

    AccountRestrictions current = current(userId);
    if (alreadyInRequestedState(current, restriction, change)) {
      return new Result(Outcome.UNCHANGED, current);
    }
    if (current.standing() == AccountStandingState.Terminated) {
      throw new AccountRestrictionChangeNotAllowedException();
    }
    String reason = change == AccountRestrictionChange.Set ? SET_REASON : CLEAR_REASON;
    try {
      return new Result(Outcome.CHANGED, store.change(userId, current.statusVersion(), restriction, change, staff, reason));
    } catch (StaleAccountStandingVersionException | AccountRestrictionUnchangedException raced) {
      AccountRestrictions now = current(userId);
      if (alreadyInRequestedState(now, restriction, change)) {
        return new Result(Outcome.UNCHANGED, now);
      }
      throw raced;
    }
  }

  private static boolean alreadyInRequestedState(AccountRestrictions current, AccountRestriction restriction, AccountRestrictionChange change) {
    return change == AccountRestrictionChange.Set ? current.has(restriction) : !current.has(restriction);
  }

  private AccountRestrictions current(UUID userId) {
    return store
        .current(userId)
        .filter(r -> userId.equals(r.userId()))
        .orElseThrow(() -> new NotFoundException("no account standing exists for this identity"));
  }
}
