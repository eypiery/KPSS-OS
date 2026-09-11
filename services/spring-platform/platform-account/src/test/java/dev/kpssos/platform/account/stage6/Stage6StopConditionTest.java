package dev.kpssos.platform.account.stage6;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — Stage-6 local prep: the STOP-CONDITION model (Stage-6 planning report
 * §14 / §18.7). Detection here is deliberately TEST-driven — there is no production control
 * plane or unattended watcher in this round (explicitly forbidden). Each scenario simulates a
 * fact a real operator would observe, then applies the ONE local disable action that exists
 * ({@link LocalCanaryRoutingPolicy#disable()}, the local equivalent of "flag off"), then proves
 * the local target path is fully closed afterward — even for an otherwise-legitimate staff
 * command.
 */
class Stage6StopConditionTest {

  private static final Stage6CanaryTelemetry TELEMETRY = new Stage6CanaryTelemetry(OpenTelemetry.noop(), TestLoggers.noop());

  @Test
  void aNonStaffTargetAttemptTriggersALocalStopDecision() {
    UUID staff = UUID.randomUUID();
    UUID nonStaff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);
      harness.seedActive(nonStaff);

      // the non-staff attempt is already denied by cohort isolation — but observing it at all
      // (an isolation-failure-adjacent signal) is itself a reason to stop the canary.
      assertThatThrownBy(() -> harness.commandService().suspendAccount(nonStaff, "stage6-stop-nonstaff-attempt"))
          .isInstanceOf(ForbiddenException.class);
      TELEMETRY.stopTriggered("non_staff_target_attempt_observed");
      harness.routingPolicy().disable();

      assertThat(harness.routingPolicy().mode()).isEqualTo(CanaryRoutingMode.OFF);
      assertThatThrownBy(() -> harness.commandService().suspendAccount(staff, "stage6-stop-after-nonstaff"))
          .as("even a legitimate staff command is refused once the local canary is disabled")
          .isInstanceOf(ForbiddenException.class);
    }
  }

  @Test
  void aSimulatedStandingDivergenceTriggersALocalStopDecision() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);

      // simulate an external comparison (the Canary Projection Low's operational relevance,
      // W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING — not remediated here): the local
      // harness's own view of standing disagrees with an "expected" value the detector holds.
      var actual = harness.standingRepository().findByUserId(staff).orElseThrow();
      var expectedByExternalComparison = dev.kpssos.contracts.generated.AccountStandingState.Suspended; // simulated mismatch
      boolean divergence = actual.standing() != expectedByExternalComparison;
      assertThat(divergence).as("the simulated comparison intentionally disagrees").isTrue();

      TELEMETRY.statusDivergenceDetected("simulated_status_divergence");
      TELEMETRY.stopTriggered("status_divergence");
      harness.routingPolicy().disable();

      assertThat(harness.routingPolicy().mode()).isEqualTo(CanaryRoutingMode.OFF);
      assertThatThrownBy(() -> harness.commandService().suspendAccount(staff, "stage6-stop-after-divergence"))
          .isInstanceOf(ForbiddenException.class);
    }
  }

  @Test
  void aPrivilegeDriftFailureTriggersALocalStopDecisionThatOutlivesReconciliation() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);

      JdbcClient owner = JdbcClient.create(harness.account().ownerConnection());
      owner
          .sql(
              "REVOKE EXECUTE ON FUNCTION"
                  + " account_lifecycle.apply_standing_transition(uuid, bigint, text, text)"
                  + " FROM kpss_account_lifecycle_app")
          .update();

      assertThatThrownBy(() -> harness.commandService().suspendAccount(staff, "stage6-stop-privilege-drift"))
          .isInstanceOf(RuntimeException.class);
      TELEMETRY.stopTriggered("privilege_drift");
      harness.routingPolicy().disable();

      // even after the owner repairs the privilege, the LOCAL stop decision holds — re-enabling
      // requires an explicit operator action (setMode), never an automatic recovery.
      harness.account().reconcileRuntimePrivilegesAsOwner();
      assertThat(harness.routingPolicy().mode()).isEqualTo(CanaryRoutingMode.OFF);
      assertThatThrownBy(() -> harness.commandService().suspendAccount(staff, "stage6-stop-after-privilege-drift"))
          .isInstanceOf(ForbiddenException.class);
    }
  }

  @Test
  void anUnexpectedCommandFailureTriggersALocalStopDecision() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);
      harness.cohortPort().simulateResolverFailure();

      assertThatThrownBy(() -> harness.commandService().suspendAccount(staff, "stage6-stop-unexpected-failure"))
          .isInstanceOf(ForbiddenException.class);
      TELEMETRY.stopTriggered("unexpected_command_failure");
      harness.routingPolicy().disable();

      harness.cohortPort().restore();
      assertThat(harness.routingPolicy().mode()).isEqualTo(CanaryRoutingMode.OFF);
      assertThatThrownBy(() -> harness.commandService().suspendAccount(staff, "stage6-stop-after-unexpected-failure"))
          .as("the stop decision itself must not auto-recover just because the underlying fault cleared")
          .isInstanceOf(ForbiddenException.class);
    }
  }
}
