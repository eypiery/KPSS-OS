package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.contracts.generated.AccountStandingState;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** W2-OWN-1 (decided 2026-11-11 by delegated owner authority) — the complete transition table, every one of the 16 cells. */
class AccountStandingTransitionMatrixTest {

  static final List<String> PERMITTED =
      List.of(
          "active->suspended",
          "active->pending_deletion",
          "suspended->active",
          "suspended->pending_deletion",
          "pending_deletion->active",
          "pending_deletion->suspended",
          "pending_deletion->terminated");

  @Test
  void exactlyTheSevenDecidedTransitionsArePermitted_andNothingElse() {
    List<String> permitted = new ArrayList<>();
    for (AccountStandingState from : AccountStandingState.values()) {
      for (AccountStandingState to : AccountStandingState.values()) {
        if (AccountStandingTransitionMatrix.permits(from, to)) {
          permitted.add(from.wireValue() + "->" + to.wireValue());
        }
      }
    }
    assertThat(permitted).containsExactlyInAnyOrderElementsOf(PERMITTED);
  }

  @Test
  void noSelfTransition_noNull_andTerminatedIsFinal() {
    for (AccountStandingState s : AccountStandingState.values()) {
      assertThat(AccountStandingTransitionMatrix.permits(s, s)).as(s.wireValue()).isFalse();
      assertThat(AccountStandingTransitionMatrix.permits(null, s)).isFalse();
      assertThat(AccountStandingTransitionMatrix.permits(s, null)).isFalse();
      assertThat(AccountStandingTransitionMatrix.permits(AccountStandingState.Terminated, s)).as("terminated -> %s", s).isFalse();
    }
    assertThat(AccountStandingTransitionMatrix.isFinal(AccountStandingState.Terminated)).isTrue();
    assertThat(AccountStandingTransitionMatrix.isFinal(AccountStandingState.PendingDeletion)).isFalse();
    assertThat(AccountStandingTransitionMatrix.isFinal(null)).isFalse();
  }

  @Test
  void terminationIsReachableOnlyFromPendingDeletion() {
    assertThat(AccountStandingTransitionMatrix.permits(AccountStandingState.Active, AccountStandingState.Terminated)).isFalse();
    assertThat(AccountStandingTransitionMatrix.permits(AccountStandingState.Suspended, AccountStandingState.Terminated)).isFalse();
    assertThat(AccountStandingTransitionMatrix.permits(AccountStandingState.PendingDeletion, AccountStandingState.Terminated)).isTrue();
  }

  @Test
  void deletionIsRequestableFromActiveAndSuspendedOnly() {
    assertThat(AccountStandingTransitionMatrix.deletionRequestableFrom(AccountStandingState.Active)).isTrue();
    assertThat(AccountStandingTransitionMatrix.deletionRequestableFrom(AccountStandingState.Suspended)).isTrue();
    assertThat(AccountStandingTransitionMatrix.deletionRequestableFrom(AccountStandingState.PendingDeletion)).isFalse();
    assertThat(AccountStandingTransitionMatrix.deletionRequestableFrom(AccountStandingState.Terminated)).isFalse();
    assertThat(AccountStandingTransitionMatrix.deletionRequestableFrom(null)).isFalse();
  }
}
