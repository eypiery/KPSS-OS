package dev.kpssos.platform.account.stage6;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.foundation.error.ConflictException;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — Stage-6 local prep: the COMMAND AUTHORIZATION matrix (Stage-6 planning
 * report §8 / §18.3). Only {@code SuspendAccount}/{@code ReactivateAccount} are ever locally
 * allowed, and only for a staff cohort member routed to the local target path; illegal
 * transitions and the two structurally-refused commands (deletion / termination) all fail
 * closed with the accepted foundation error taxonomy.
 */
class Stage6CommandAuthorizationMatrixIT {

  @Test
  void staffLocalTestSuspendAccountIsLocallyAllowed() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);

      var result = harness.commandService().suspendAccount(staff, "stage6-matrix-suspend");

      assertThat(result.standing()).isEqualTo(AccountStandingState.Suspended);
    }
  }

  @Test
  void staffLocalTestReactivateAccountIsLocallyAllowed() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);
      harness.commandService().suspendAccount(staff, "stage6-matrix-setup-suspend");

      var result = harness.commandService().reactivateAccount(staff, "stage6-matrix-reactivate");

      assertThat(result.standing()).isEqualTo(AccountStandingState.Active);
    }
  }

  @Test
  void nonStaffIsDeniedForBothCommands() {
    UUID nonStaff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of())) {
      harness.seedActive(nonStaff);

      assertThatThrownBy(() -> harness.commandService().suspendAccount(nonStaff, "stage6-matrix-nonstaff-suspend"))
          .isInstanceOf(ForbiddenException.class);
      assertThatThrownBy(() -> harness.commandService().reactivateAccount(nonStaff, "stage6-matrix-nonstaff-reactivate"))
          .isInstanceOf(ForbiddenException.class);
    }
  }

  @Test
  void requestAccountDeletionIsUnavailableAtStage6() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);

      assertThatThrownBy(
              () -> harness.commandService().execute(Stage6Command.REQUEST_ACCOUNT_DELETION, staff, "stage6-matrix-deletion"))
          .isInstanceOf(ForbiddenException.class);

      assertThat(harness.standingRepository().findByUserId(staff))
          .get()
          .extracting(dev.kpssos.platform.account.AccountStanding::standing)
          .isEqualTo(AccountStandingState.Active);
    }
  }

  @Test
  void terminateAccountIsUnavailableAtStage6() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);

      assertThatThrownBy(
              () -> harness.commandService().execute(Stage6Command.TERMINATE_ACCOUNT, staff, "stage6-matrix-termination"))
          .isInstanceOf(ForbiddenException.class);

      assertThat(harness.standingRepository().findByUserId(staff))
          .get()
          .extracting(dev.kpssos.platform.account.AccountStanding::standing)
          .isEqualTo(AccountStandingState.Active);
    }
  }

  @Test
  void anIllegalLifecycleTransitionIsAnAcceptedDomainFailure() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);
      harness.commandService().suspendAccount(staff, "stage6-matrix-illegal-setup");

      // already suspended — SuspendAccount again is illegal (precondition: must be active).
      assertThatThrownBy(() -> harness.commandService().suspendAccount(staff, "stage6-matrix-illegal-repeat"))
          .isInstanceOf(ConflictException.class);

      assertThat(harness.standingRepository().findByUserId(staff))
          .get()
          .extracting(dev.kpssos.platform.account.AccountStanding::standing)
          .isEqualTo(AccountStandingState.Suspended);
    }
  }
}
