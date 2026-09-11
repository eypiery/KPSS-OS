package dev.kpssos.platform.account.stage6;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — Stage-6 local prep: the DISABLE / RECOVERY model (Stage-6 planning
 * report §15 / §18.8; MIGRATION_ROADMAP.md §M12.4 Stage 6 Rollback column "flag off"). No
 * unattended production auto-recovery is modelled anywhere — every re-enable in these tests is
 * an explicit call the test itself makes, exactly the operator action the real mechanism would
 * require.
 */
class Stage6DisableRecoveryIT {

  @Test
  void offBlocksAllTargetOperationsFromTheStart() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff), CanaryRoutingMode.OFF)) {
      harness.seedActive(staff);

      assertThatThrownBy(() -> harness.commandService().suspendAccount(staff, "stage6-disable-off-start"))
          .isInstanceOf(ForbiddenException.class);
    }
  }

  @Test
  void aLocalReEnableAfterDisableDoesNotCorruptThePreviouslyMutatedStanding() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);

      var suspended = harness.commandService().suspendAccount(staff, "stage6-disable-setup-suspend");
      assertThat(suspended.standing()).isEqualTo(AccountStandingState.Suspended);
      long versionAfterSuspend = suspended.statusVersion();

      // canonical rollback: flag off.
      harness.routingPolicy().disable();
      assertThatThrownBy(() -> harness.commandService().reactivateAccount(staff, "stage6-disable-while-off"))
          .isInstanceOf(ForbiddenException.class);

      // the standing mutated BEFORE the disable is untouched by the disable itself.
      var afterDisable = harness.standingRepository().findByUserId(staff).orElseThrow();
      assertThat(afterDisable.standing()).isEqualTo(AccountStandingState.Suspended);
      assertThat(afterDisable.statusVersion()).isEqualTo(versionAfterSuspend);

      // an explicit local re-enable (never automatic) resumes cleanly from the preserved state.
      harness.routingPolicy().setMode(CanaryRoutingMode.LOCAL_TEST_ONLY);
      var reactivated = harness.commandService().reactivateAccount(staff, "stage6-disable-reenable-reactivate");

      assertThat(reactivated.standing()).isEqualTo(AccountStandingState.Active);
      assertThat(reactivated.statusVersion()).isEqualTo(versionAfterSuspend + 1);
      assertThat(harness.standingRepository().transitionsFor(staff))
          .as("bootstrap + suspend + reactivate — three facts, none lost, none duplicated by the disable/re-enable cycle")
          .hasSize(3);
    }
  }
}
