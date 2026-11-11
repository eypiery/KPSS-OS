package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.events.AccountEventRelays;
import dev.kpssos.platform.account.stage6.Stage6LocalHarness;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17, end to end — Wave 2 gap S1: the test-only {@link CanaryStandingProjection}
 * consumes {@code account.status.changed} events that were produced by REAL
 * {@code Stage6AccountCommandService} commands (no synthetic fixture): command → V013 primitive
 * (standing + audit + outbox row, one call) → the unchanged Wave-1 relay → the real local
 * PostgreSQL backbone → the projection's {@code (append_xid, event_id)} cursor.
 */
class CanaryProjectionFromRealCommandsIT {

  @Test
  void theCanaryProjectionTracksStandingProducedByRealSuspendAndReactivateCommands() {
    UUID staff = UUID.randomUUID();
    try (Stage6LocalHarness stage6 = new Stage6LocalHarness(Set.of(staff));
        ShadowBackboneHarness backboneHarness = new ShadowBackboneHarness()) {
      stage6.seedActive(staff);
      OutboxRelay relay =
          AccountEventRelays.create(stage6.account().runtimeDataSource(), backboneHarness.backbone(), new ObjectMapper());
      CanaryStandingProjection canary =
          new CanaryStandingProjection(
              JdbcClient.create(backboneHarness.backboneReaderDataSource()),
              new ObjectMapper(),
              new AccountRegistrationShadowTelemetry(OpenTelemetry.noop(), TestLoggers.noop()));

      AccountStanding suspended = stage6.commandService().suspendAccount(staff, "e2e-suspend");
      assertThat(relay.drainOnce(10).published()).isEqualTo(1);
      assertThat(canary.drain()).isEqualTo(1);
      assertThat(canary.projectedVersion(staff)).isEqualTo(suspended.statusVersion());
      assertThat(canary.projectedStanding(staff)).isEqualTo("suspended");
      assertThat(canary.checkAccess(staff)).isEqualTo(CanaryStandingProjection.AccessDecision.DENY);

      AccountStanding reactivated = stage6.commandService().reactivateAccount(staff, "e2e-reactivate");
      AccountStanding suspendedAgain = stage6.commandService().suspendAccount(staff, "e2e-suspend-again");
      AccountStanding finalStanding = stage6.commandService().reactivateAccount(staff, "e2e-reactivate-again");
      assertThat(relay.drainOnce(10).published()).isEqualTo(3);
      assertThat(canary.drain()).isEqualTo(3);

      assertThat(reactivated.statusVersion()).isEqualTo(2);
      assertThat(suspendedAgain.statusVersion()).isEqualTo(3);
      assertThat(canary.projectedVersion(staff)).isEqualTo(finalStanding.statusVersion()).isEqualTo(4);
      assertThat(canary.projectedStanding(staff)).isEqualTo(finalStanding.standing().wireValue()).isEqualTo("active");
      assertThat(canary.isGapped(staff)).isFalse();
      assertThat(canary.isConflicted(staff)).isFalse();
      assertThat(canary.checkAccess(staff)).isEqualTo(CanaryStandingProjection.AccessDecision.ALLOW);

      // at-least-once: a re-publish (e.g. relay crash before mark) is a no-op duplicate downstream
      assertThat(relay.drainOnce(10).claimed()).isZero();
      assertThat(backboneHarness.backboneCount()).isEqualTo(4);
    }
  }
}
