package dev.kpssos.platform.account.restriction;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.contracts.generated.AccountRestriction;
import dev.kpssos.platform.account.restriction.AccountRestrictionPolicy.Decision;
import dev.kpssos.platform.account.restriction.AccountRestrictionPolicy.Sensitivity;
import java.util.EnumSet;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** W2-OWN-2 (decided 2026-11-11 by delegated owner authority) — the meaning of the two restrictions, every combination. */
class AccountRestrictionPolicyTest {

  private static final Set<AccountRestriction> NONE = EnumSet.noneOf(AccountRestriction.class);

  @Test
  void noRestrictionPermitsEverything() {
    for (Sensitivity s : Sensitivity.values()) {
      assertThat(AccountRestrictionPolicy.decide(NONE, s, false)).isEqualTo(Decision.PERMIT);
      assertThat(AccountRestrictionPolicy.decide(NONE, s, true)).isEqualTo(Decision.PERMIT);
    }
  }

  @Test
  void globalLockRefusesEveryAuthenticatedAction_evenAfterReauthentication() {
    for (Set<AccountRestriction> set :
        java.util.List.of(EnumSet.of(AccountRestriction.GlobalLock), EnumSet.allOf(AccountRestriction.class))) {
      for (Sensitivity s : Sensitivity.values()) {
        assertThat(AccountRestrictionPolicy.decide(set, s, false)).isEqualTo(Decision.DENY_LOCKED);
        assertThat(AccountRestrictionPolicy.decide(set, s, true)).isEqualTo(Decision.DENY_LOCKED);
      }
    }
  }

  @Test
  void stepUpRequiredGatesOnlySensitiveActions_untilARecentReauthentication() {
    Set<AccountRestriction> stepUp = EnumSet.of(AccountRestriction.StepUpRequired);
    assertThat(AccountRestrictionPolicy.decide(stepUp, Sensitivity.SENSITIVE, false)).isEqualTo(Decision.STEP_UP_REQUIRED);
    assertThat(AccountRestrictionPolicy.decide(stepUp, Sensitivity.SENSITIVE, true)).isEqualTo(Decision.PERMIT);
    assertThat(AccountRestrictionPolicy.decide(stepUp, Sensitivity.ORDINARY, false)).isEqualTo(Decision.PERMIT);
  }

  @Test
  void anUnknownInputFailsClosed() {
    assertThat(AccountRestrictionPolicy.decide(null, Sensitivity.ORDINARY, true)).isEqualTo(Decision.DENY_LOCKED);
    assertThat(AccountRestrictionPolicy.decide(NONE, null, true)).isEqualTo(Decision.DENY_LOCKED);
  }

  @Test
  void theVocabularyIsExactlyTheTwoDecidedRestrictions() {
    assertThat(EnumSet.allOf(AccountRestriction.class)).extracting(AccountRestriction::wireValue).containsExactly("global_lock", "step_up_required");
  }
}
