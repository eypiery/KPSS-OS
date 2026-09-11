package dev.kpssos.platform.account.stage6;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — Stage-6 local prep: the COHORT ISOLATION matrix (Stage-6 planning
 * report §6 / §18.1). Proves that only a server-verified staff-cohort member can ever reach
 * the Stage-6 local target command path, through the real {@link Stage6AccountCommandService}
 * + accepted W2-B mutation boundary — never a simulated/shortcut check.
 */
class Stage6CohortIsolationIT {

  @Test
  void aCohortMemberCanReachThePermittedLocalTargetCommandPath() {
    UUID member = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(member))) {
      harness.seedActive(member);

      var result = harness.commandService().suspendAccount(member, "stage6-it-member");

      assertThat(result.standing()).isEqualTo(AccountStandingState.Suspended);
    }
  }

  @Test
  void aNonMemberCannotReachTheLocalTargetCommandPath() {
    UUID nonMember = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of())) {
      harness.seedActive(nonMember);

      assertThatThrownBy(() -> harness.commandService().suspendAccount(nonMember, "stage6-it-nonmember"))
          .isInstanceOf(ForbiddenException.class);

      assertThat(harness.standingRepository().findByUserId(nonMember))
          .as("a refused command must never mutate standing")
          .get()
          .extracting(dev.kpssos.platform.account.AccountStanding::standing)
          .isEqualTo(AccountStandingState.Active);
    }
  }

  @Test
  void anAdjacentUuidToAMemberDoesNotAccidentallyMatch() {
    UUID member = UUID.randomUUID();
    UUID adjacent = new UUID(member.getMostSignificantBits(), member.getLeastSignificantBits() ^ 1L);
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(member))) {
      harness.seedActive(adjacent);

      assertThatThrownBy(() -> harness.commandService().suspendAccount(adjacent, "stage6-it-adjacent"))
          .isInstanceOf(ForbiddenException.class);

      assertThat(harness.standingRepository().findByUserId(adjacent))
          .get()
          .extracting(dev.kpssos.platform.account.AccountStanding::standing)
          .isEqualTo(AccountStandingState.Active);
    }
  }

  @Test
  void anEmptyCohortProducesNoTargetRoutingForAnyone() {
    UUID user = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of())) {
      harness.seedActive(user);

      assertThatThrownBy(() -> harness.commandService().suspendAccount(user, "stage6-it-empty-cohort"))
          .isInstanceOf(ForbiddenException.class);
    }
  }

  @Test
  void indeterminateMembershipDeniesEvenForAKnownUserId() {
    UUID user = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(), Set.of(user), CanaryRoutingMode.LOCAL_TEST_ONLY)) {
      harness.seedActive(user);

      assertThatThrownBy(() -> harness.commandService().suspendAccount(user, "stage6-it-indeterminate"))
          .isInstanceOf(ForbiddenException.class);

      assertThat(harness.standingRepository().findByUserId(user))
          .get()
          .extracting(dev.kpssos.platform.account.AccountStanding::standing)
          .isEqualTo(AccountStandingState.Active);
    }
  }
}
