package dev.kpssos.platform.account.restriction;

import dev.kpssos.contracts.generated.AccountRestriction;
import java.util.Set;

/**
 * The meaning of the W2-OWN-2 restriction vocabulary (decided 2026-11-11 by delegated owner authority) as one pure,
 * total decision, for whichever request edge enforces it (the edge owns the authentication-time evidence; this context
 * does not):
 *
 * <ul>
 *   <li>{@code global_lock} — every authenticated action is refused ({@link Decision#DENY_LOCKED}), sensitive or not,
 *       recently re-authenticated or not;
 *   <li>{@code step_up_required} — a {@link Sensitivity#SENSITIVE} action requires a recent re-authentication
 *       ({@link Decision#STEP_UP_REQUIRED} without it); an ordinary action is unaffected.
 * </ul>
 *
 * <p>Fail closed: an unknown (null) restriction set is treated as locked.
 */
public final class AccountRestrictionPolicy {

  public enum Sensitivity {
    ORDINARY,
    SENSITIVE
  }

  public enum Decision {
    PERMIT,
    STEP_UP_REQUIRED,
    DENY_LOCKED
  }

  private AccountRestrictionPolicy() {}

  public static Decision decide(Set<AccountRestriction> restrictions, Sensitivity sensitivity, boolean recentlyReauthenticated) {
    if (restrictions == null || sensitivity == null || restrictions.contains(AccountRestriction.GlobalLock)) {
      return Decision.DENY_LOCKED;
    }
    if (sensitivity == Sensitivity.SENSITIVE && restrictions.contains(AccountRestriction.StepUpRequired) && !recentlyReauthenticated) {
      return Decision.STEP_UP_REQUIRED;
    }
    return Decision.PERMIT;
  }
}
