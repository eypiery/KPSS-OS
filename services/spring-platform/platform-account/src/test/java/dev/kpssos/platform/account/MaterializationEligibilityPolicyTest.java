package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.MaterializationEligibilityPolicy.Verdict;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * W4-G — the owner's ONE materialization classification. Every currently defined {@link AccountStandingState} is asserted
 * explicitly (not via a loop that could mirror a bug), and the fail-closed handling of a standing the policy does not
 * classify is proven with deliberately incomplete tables (an enum constant cannot be added at test time).
 */
class MaterializationEligibilityPolicyTest {

  private final MaterializationEligibilityPolicy policy = MaterializationEligibilityPolicy.standard();

  // ---- every defined standing, explicitly -------------------------------------------------------------------------------

  @Test
  void activeIsEligible() {
    assertThat(policy.classify(AccountStandingState.Active)).isEqualTo(Verdict.ELIGIBLE);
  }

  @Test
  void suspendedIsEligible_aSuspensionRestrictsAccessButDeletesNothing() {
    assertThat(policy.classify(AccountStandingState.Suspended)).isEqualTo(Verdict.ELIGIBLE);
  }

  @Test
  void pendingDeletionIsNotEligible_theDeletionTombstoneIsSet() {
    assertThat(policy.classify(AccountStandingState.PendingDeletion)).isEqualTo(Verdict.NOT_ELIGIBLE);
  }

  @Test
  void terminatedIsNotEligible_theDeletionWorkflowIsFinalized() {
    assertThat(policy.classify(AccountStandingState.Terminated)).isEqualTo(Verdict.NOT_ELIGIBLE);
  }

  // ---- exhaustiveness: a new state cannot be added without being classified ---------------------------------------------

  @Test
  void theStandardTableClassifiesEveryConstantOfTheGeneratedEnum_andNothingElse() {
    assertThat(policy.classifiedStandings()).containsExactlyInAnyOrder(AccountStandingState.values());
    assertThat(policy.classifiedStandings()).hasSameSizeAs(AccountStandingState.values());
  }

  @Test
  void theGeneratedEnumStillHasExactlyTheFourKnownStates_soANewOneForcesAnExplicitDecisionHere() {
    assertThat(Arrays.stream(AccountStandingState.values()).map(AccountStandingState::wireValue))
        .containsExactlyInAnyOrder("active", "suspended", "pending_deletion", "terminated");
  }

  @Test
  void exactlyTheTwoDeletionStatesAreRefused_everyOtherDefinedStateIsMaterializable() {
    Set<AccountStandingState> refused =
        Arrays.stream(AccountStandingState.values()).filter(s -> policy.classify(s) == Verdict.NOT_ELIGIBLE).collect(java.util.stream.Collectors.toSet());
    assertThat(refused).containsExactlyInAnyOrder(AccountStandingState.PendingDeletion, AccountStandingState.Terminated);
  }

  // ---- fail closed ------------------------------------------------------------------------------------------------------

  @Test
  void aStandingTheTableDoesNotClassifyIsNotEligible_thereIsNoDefaultYes() {
    // a table that names only `active`: suspended / pending_deletion / terminated are all "unclassified" here
    MaterializationEligibilityPolicy partial = new MaterializationEligibilityPolicy(Map.of(AccountStandingState.Active, Verdict.ELIGIBLE));

    assertThat(partial.classify(AccountStandingState.Active)).isEqualTo(Verdict.ELIGIBLE);
    assertThat(partial.classify(AccountStandingState.Suspended)).isEqualTo(Verdict.NOT_ELIGIBLE);
    assertThat(partial.classify(AccountStandingState.PendingDeletion)).isEqualTo(Verdict.NOT_ELIGIBLE);
    assertThat(partial.classify(AccountStandingState.Terminated)).isEqualTo(Verdict.NOT_ELIGIBLE);
  }

  @Test
  void anEmptyTableMaterializesNobody() {
    MaterializationEligibilityPolicy empty = new MaterializationEligibilityPolicy(new EnumMap<>(AccountStandingState.class));
    for (AccountStandingState s : AccountStandingState.values()) {
      assertThat(empty.classify(s)).as(s.wireValue()).isEqualTo(Verdict.NOT_ELIGIBLE);
    }
  }

  @Test
  void aNullStandingIsNotEligible() {
    assertThat(policy.classify(null)).isEqualTo(Verdict.NOT_ELIGIBLE);
  }

  @Test
  void theVerdictVocabularyHasNoThirdValueACallerCouldReadAsYes() {
    assertThat(Verdict.values()).containsExactly(Verdict.ELIGIBLE, Verdict.NOT_ELIGIBLE);
  }

  // ---- the decision is by identity, not by name shape or order ------------------------------------------------------------

  @Test
  void theDecisionIsIndependentOfEnumOrder() {
    // the classification a reader sees in the table is the one applied; reordering / ordinals cannot change it
    for (AccountStandingState s : AccountStandingState.values()) {
      Verdict expected = (s == AccountStandingState.PendingDeletion || s == AccountStandingState.Terminated) ? Verdict.NOT_ELIGIBLE : Verdict.ELIGIBLE;
      assertThat(policy.classify(s)).as(s.name()).isEqualTo(expected);
    }
  }

  @Test
  void theClassifiedSetIsNotAMutableViewOfThePolicy() {
    assertThatThrownBy(() -> policy.classifiedStandings().clear()).isInstanceOf(UnsupportedOperationException.class);
    // …and a table handed to the constructor is copied, so mutating it later cannot flip a decision
    Map<AccountStandingState, Verdict> table = new EnumMap<>(AccountStandingState.class);
    table.put(AccountStandingState.Terminated, Verdict.NOT_ELIGIBLE);
    MaterializationEligibilityPolicy copied = new MaterializationEligibilityPolicy(table);
    table.put(AccountStandingState.Terminated, Verdict.ELIGIBLE);
    assertThat(copied.classify(AccountStandingState.Terminated)).isEqualTo(Verdict.NOT_ELIGIBLE);
  }

  @Test
  void aNullTableIsRejected() {
    assertThatThrownBy(() -> new MaterializationEligibilityPolicy(null)).isInstanceOf(IllegalArgumentException.class);
  }
}
