package dev.kpssos.platform.account;

import dev.kpssos.contracts.generated.AccountStandingState;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/**
 * The account standing transition matrix — owner decision W2-OWN-1 (decided 2026-11-11 by delegated owner authority).
 * The COMPLETE set of permitted transitions; nothing else is allowed:
 *
 * <pre>
 *   active           -&gt; suspended | pending_deletion
 *   suspended        -&gt; active    | pending_deletion   (deletion is a user right even while suspended)
 *   pending_deletion -&gt; active    | suspended          (cancellation inside the grace window, back to the prior standing)
 *   pending_deletion -&gt; terminated                     (system after the grace window, or an authorized staff principal)
 *   terminated       -&gt; (nothing: final; a new account is a new identity)
 * </pre>
 *
 * <p>The database enforces the SAME matrix inside the one audited CAS core every primitive goes through
 * ({@code account_lifecycle.standing_transition_permitted}, V014). This class is the Java mirror the services use to
 * refuse early without a write; {@code AccountTransitionMatrixIT} pins both to the same table.
 */
public final class AccountStandingTransitionMatrix {

  private static final Map<AccountStandingState, Set<AccountStandingState>> PERMITTED = new EnumMap<>(AccountStandingState.class);

  static {
    PERMITTED.put(AccountStandingState.Active, EnumSet.of(AccountStandingState.Suspended, AccountStandingState.PendingDeletion));
    PERMITTED.put(AccountStandingState.Suspended, EnumSet.of(AccountStandingState.Active, AccountStandingState.PendingDeletion));
    PERMITTED.put(
        AccountStandingState.PendingDeletion,
        EnumSet.of(AccountStandingState.Active, AccountStandingState.Suspended, AccountStandingState.Terminated));
    PERMITTED.put(AccountStandingState.Terminated, EnumSet.noneOf(AccountStandingState.class));
  }

  private AccountStandingTransitionMatrix() {}

  /** True iff {@code from -> to} is a permitted transition. {@code null} is never permitted. */
  public static boolean permits(AccountStandingState from, AccountStandingState to) {
    return from != null && to != null && PERMITTED.get(from).contains(to);
  }

  /** The standings a deletion may be requested from, and therefore the only ones a cancellation can restore. */
  public static boolean deletionRequestableFrom(AccountStandingState standing) {
    return permits(standing, AccountStandingState.PendingDeletion);
  }

  /** True iff the standing is final (no outgoing transition). */
  public static boolean isFinal(AccountStandingState standing) {
    return standing != null && PERMITTED.get(standing).isEmpty();
  }
}
