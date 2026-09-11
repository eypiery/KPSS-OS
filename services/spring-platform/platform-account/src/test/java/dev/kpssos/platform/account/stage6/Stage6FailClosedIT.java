package dev.kpssos.platform.account.stage6;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — Stage-6 local prep: the FAIL-CLOSED attack matrix (Stage-6 planning
 * report §17 / §18.5). Every scenario proves ZERO unauthorized mutation — the durable standing
 * for the attacked account is either absent or unchanged after the attack.
 */
class Stage6FailClosedIT {

  @Test
  void aCohortResolverFailureDeniesWithoutMutation() {
    UUID user = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(user))) {
      harness.seedActive(user);
      harness.cohortPort().simulateResolverFailure();

      assertThatThrownBy(() -> harness.commandService().suspendAccount(user, "stage6-failclosed-cohort-resolver"))
          .isInstanceOf(ForbiddenException.class);

      assertActive(harness, user);
    }
  }

  @Test
  void aRoutingResolverFailureDeniesWithoutMutation() {
    UUID user = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(user))) {
      harness.seedActive(user);
      harness.routingPolicy().simulateResolverFailure();

      assertThatThrownBy(() -> harness.commandService().suspendAccount(user, "stage6-failclosed-routing-resolver"))
          .isInstanceOf(ForbiddenException.class);

      assertActive(harness, user);
    }
  }

  @Test
  void offModeDeniesEvenAConfirmedStaffMember() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff), CanaryRoutingMode.OFF)) {
      harness.seedActive(staff);

      assertThatThrownBy(() -> harness.commandService().suspendAccount(staff, "stage6-failclosed-off-mode"))
          .isInstanceOf(ForbiddenException.class);

      assertActive(harness, staff);
    }
  }

  @Test
  void indeterminateMembershipDeniesWithoutMutation() {
    UUID user = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(), Set.of(user), CanaryRoutingMode.LOCAL_TEST_ONLY)) {
      harness.seedActive(user);

      assertThatThrownBy(() -> harness.commandService().suspendAccount(user, "stage6-failclosed-indeterminate"))
          .isInstanceOf(ForbiddenException.class);

      assertActive(harness, user);
    }
  }

  @Test
  void missingRuntimeDbCapabilityFailsClosedAtTheMutationBoundary() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);

      // operator incident-containment: revoke the accepted W2-B mutation primitive mid-stream —
      // the same real-privilege-revocation technique proven in Stage5FailClosedValidationIT.
      JdbcClient owner = JdbcClient.create(harness.account().ownerConnection());
      owner
          .sql(
              "REVOKE EXECUTE ON FUNCTION"
                  + " account_lifecycle.apply_standing_transition(uuid, bigint, text, text)"
                  + " FROM kpss_account_lifecycle_app")
          .update();

      assertThatThrownBy(() -> harness.commandService().suspendAccount(staff, "stage6-failclosed-missing-privilege"))
          .isInstanceOf(RuntimeException.class);

      assertActive(harness, staff);
    }
  }

  @Test
  void anIllegalCommandDeniesWithoutMutation() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);

      assertThatThrownBy(
              () -> harness.commandService().execute(Stage6Command.TERMINATE_ACCOUNT, staff, "stage6-failclosed-illegal-command"))
          .isInstanceOf(ForbiddenException.class);

      assertActive(harness, staff);
    }
  }

  @Test
  void aDependencyErrorBeforeMutationLeavesNoTrace() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);
      harness.cohortPort().simulateResolverFailure();

      assertThatThrownBy(() -> harness.commandService().reactivateAccount(staff, "stage6-failclosed-dependency-error"))
          .isInstanceOf(ForbiddenException.class);

      assertThat(harness.standingRepository().transitionsFor(staff))
          .as("no new transition row was ever appended by the refused attempt")
          .hasSize(1); // only the original bootstrap transition from seedActive()
    }
  }

  private static void assertActive(Stage6LocalHarness harness, UUID user) {
    assertThat(harness.standingRepository().findByUserId(user))
        .get()
        .extracting(dev.kpssos.platform.account.AccountStanding::standing)
        .isEqualTo(AccountStandingState.Active);
  }
}
