package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.shadow.CanaryStandingProjection.AccessDecision;
import dev.kpssos.platform.account.shadow.CanaryStandingProjection.Disposition;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the LOCAL canary security-standing projection, fed
 * {@code account.status.changed} events through the SAME real relay/backbone the shadow
 * consumer uses. It proves the §C10 monotonic {@code aggregateVersion} ordering policy and
 * the fail-closed rule: a missing / gapped / unavailable projection never grants access.
 *
 * <p>The status events are SYNTHETIC test fixtures — there is NO authoritative
 * {@code account.status.changed} producer, and this projection is NOT wired to production
 * request authorization.
 */
class CanaryStandingProjectionIT {

  private ShadowBackboneHarness harness;
  private CanaryStandingProjection canary;

  @BeforeEach
  void setUp() {
    harness = new ShadowBackboneHarness();
    canary =
        new CanaryStandingProjection(
            JdbcClient.create(harness.backboneReaderDataSource()),
            new ObjectMapper(),
            new AccountRegistrationShadowTelemetry(OpenTelemetry.noop(), TestLoggers.noop()));
  }

  @AfterEach
  void tearDown() {
    if (harness != null) {
      harness.close();
    }
  }

  private void publishStatus(UUID user, long version, String standing, String change) {
    harness.publish(RegistrationEventFixtures.statusChanged(user, version, standing, change));
  }

  @Test // 27 — first event version N accepted
  void theFirstStatusEventIsAccepted() {
    UUID user = RegistrationEventFixtures.deterministicUser(60);
    publishStatus(user, 3, "suspended", "suspended");
    assertThat(canary.drain()).isEqualTo(1);
    assertThat(canary.projectedVersion(user)).isEqualTo(3);
    assertThat(canary.projectedStanding(user)).isEqualTo("suspended");
  }

  @Test // 28 — duplicate version N is idempotent
  void aDuplicateVersionIsIdempotent() {
    UUID user = RegistrationEventFixtures.deterministicUser(61);
    publishStatus(user, 2, "suspended", "suspended");
    publishStatus(user, 2, "active", "reactivated"); // same version, different payload — MUST NOT apply
    canary.drain();
    assertThat(canary.projectedVersion(user)).isEqualTo(2);
    assertThat(canary.projectedStanding(user)).isEqualTo("suspended");
  }

  @Test // 29 — an older N-1 is stale and ignored
  void anOlderVersionIsStaleAndNeverOverwritesNewerState() {
    UUID user = RegistrationEventFixtures.deterministicUser(62);
    publishStatus(user, 5, "suspended", "suspended");
    canary.drain();
    publishStatus(user, 4, "active", "reactivated");
    canary.drain();
    assertThat(canary.projectedVersion(user)).isEqualTo(5);
    assertThat(canary.projectedStanding(user)).isEqualTo("suspended");
  }

  @Test // 30 — the expected next N+1 is applied
  void theExpectedNextVersionIsApplied() {
    UUID user = RegistrationEventFixtures.deterministicUser(63);
    publishStatus(user, 5, "suspended", "suspended");
    canary.drain();
    publishStatus(user, 6, "active", "reactivated");
    canary.drain();
    assertThat(canary.projectedVersion(user)).isEqualTo(6);
    assertThat(canary.projectedStanding(user)).isEqualTo("active");
    assertThat(canary.checkAccess(user)).isEqualTo(AccessDecision.ALLOW);
  }

  @Test // 31 — a gap fails closed / is observable and never grants access
  void aVersionGapFailsClosed() {
    UUID user = RegistrationEventFixtures.deterministicUser(64);
    publishStatus(user, 5, "active", "reactivated");
    canary.drain();
    assertThat(canary.checkAccess(user)).isEqualTo(AccessDecision.ALLOW);

    publishStatus(user, 8, "active", "reactivated"); // missing 6, 7
    canary.drain();
    assertThat(canary.isGapped(user)).isTrue();
    assertThat(canary.projectedVersion(user)).as("did not silently apply across the gap").isEqualTo(5);
    assertThat(canary.checkAccess(user)).as("a gapped projection never grants access").isEqualTo(AccessDecision.DENY);
  }

  @Test // 31 — projection missing / unavailable never grants access
  void aMissingOrUnavailableProjectionNeverGrantsAccess() {
    UUID unknown = RegistrationEventFixtures.deterministicUser(65);
    assertThat(canary.checkAccess(unknown)).isEqualTo(AccessDecision.DENY);

    UUID active = RegistrationEventFixtures.deterministicUser(66);
    publishStatus(active, 0, "active", "reactivated");
    canary.drain();
    assertThat(canary.checkAccess(active)).isEqualTo(AccessDecision.ALLOW);

    canary.markUnavailable();
    assertThat(canary.checkAccess(active)).as("a projection outage fails closed").isEqualTo(AccessDecision.DENY);
  }

  @Test // ordering end to end, in one ordered stream
  void aFullOrderedStreamAppliesMonotonically() {
    UUID user = RegistrationEventFixtures.deterministicUser(67);
    publishStatus(user, 0, "active", "reactivated");
    publishStatus(user, 1, "suspended", "suspended");
    publishStatus(user, 1, "suspended", "suspended"); // duplicate
    publishStatus(user, 2, "active", "reactivated");
    canary.drain();

    assertThat(canary.projectedVersion(user)).isEqualTo(2);
    assertThat(canary.projectedStanding(user)).isEqualTo("active");
    // a stale straggler after the fact
    assertThat(canary.apply(RegistrationEventFixtures.serialize(statusEnvelope(user, 1, "terminated"))))
        .isEqualTo(Disposition.STALE);
    assertThat(canary.projectedVersion(user)).isEqualTo(2);
  }

  private java.util.Map<String, Object> statusEnvelope(UUID user, long version, String standing) {
    java.util.Map<String, Object> e = new java.util.LinkedHashMap<>();
    e.put("eventId", UUID.randomUUID().toString());
    e.put("type", "account.status.changed");
    e.put("version", "1.0.0");
    e.put("occurredAt", java.time.Instant.now().toString());
    e.put("producer", "kpss-account-lifecycle");
    e.put("aggregateType", "account");
    e.put("aggregateId", user.toString());
    e.put("aggregateVersion", version);
    e.put("payload", java.util.Map.of("userId", user.toString(), "standing", standing, "change", "terminated"));
    return e;
  }
}
