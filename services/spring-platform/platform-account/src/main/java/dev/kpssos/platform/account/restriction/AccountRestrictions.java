package dev.kpssos.platform.account.restriction;

import dev.kpssos.contracts.generated.AccountRestriction;
import dev.kpssos.contracts.generated.AccountStandingState;
import java.util.Collections;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;

/**
 * The platform-global restrictions in force for one account (W2-OWN-2, decided 2026-11-11 by delegated owner authority),
 * with the account standing and the ONE per-account {@code statusVersion} they are versioned on. {@code restrictions}
 * reuses the generated neutral enum ({@link AccountRestriction}); this context defines no second vocabulary.
 */
public record AccountRestrictions(UUID userId, AccountStandingState standing, long statusVersion, Set<AccountRestriction> restrictions) {

  public AccountRestrictions {
    if (userId == null || standing == null || restrictions == null) {
      throw new IllegalArgumentException("AccountRestrictions requires userId, standing and a restriction set");
    }
    if (statusVersion < 0) {
      throw new IllegalArgumentException("statusVersion must not be negative");
    }
    restrictions = restrictions.isEmpty()
        ? Collections.unmodifiableSet(EnumSet.noneOf(AccountRestriction.class))
        : Collections.unmodifiableSet(EnumSet.copyOf(restrictions));
  }

  public boolean has(AccountRestriction restriction) {
    return restrictions.contains(restriction);
  }
}
