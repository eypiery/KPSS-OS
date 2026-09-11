package dev.kpssos.platform.account.stage6;

import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.account.AccountStandingRepository;
import dev.kpssos.platform.account.PostgresAccountStandingRepository;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.Set;
import java.util.UUID;

/**
 * Test-only composition root for Stage-6 local prep (Stage-6 planning report §4 "Test-Only
 * Command Façade"). Plain Java composition over a REAL PostgreSQL 17 (Testcontainers) Account
 * Lifecycle datastore — reuses the accepted W2-B provisioning/persistence stack unmodified.
 *
 * <p>NOT a Spring component, NOT an HTTP controller, NOT a scheduler, NOT an {@code
 * ApplicationRunner}/{@code CommandLineRunner}. Nothing here is imported by {@code
 * AccountLifecycleModule} or reachable from {@code platform-app} — see {@code
 * Stage6NoProductionActivationTest}.
 */
public final class Stage6LocalHarness implements AutoCloseable {

  private final AccountLifecycleProvisioning account;
  private final AccountStandingRepository standingRepository;
  private final InMemoryStaffCohortPort cohortPort;
  private final LocalCanaryRoutingPolicy routingPolicy;
  private final Stage6CanaryTelemetry telemetry;
  private final Stage6AccountCommandService commandService;

  public Stage6LocalHarness(Set<UUID> staffUsers) {
    this(staffUsers, CanaryRoutingMode.LOCAL_TEST_ONLY);
  }

  public Stage6LocalHarness(Set<UUID> staffUsers, CanaryRoutingMode initialMode) {
    this(staffUsers, Set.of(), initialMode);
  }

  public Stage6LocalHarness(Set<UUID> staffUsers, Set<UUID> indeterminateUsers, CanaryRoutingMode initialMode) {
    this.account = AccountLifecycleProvisioning.migrated();
    this.standingRepository = new PostgresAccountStandingRepository(account.runtimeDataSource().dataSource());
    this.cohortPort = new InMemoryStaffCohortPort(staffUsers, indeterminateUsers);
    this.routingPolicy = new LocalCanaryRoutingPolicy(initialMode);
    this.telemetry = new Stage6CanaryTelemetry(OpenTelemetry.noop(), TestLoggers.noop());
    this.commandService = new Stage6AccountCommandService(standingRepository, cohortPort, routingPolicy, telemetry);
  }

  public AccountLifecycleProvisioning account() {
    return account;
  }

  public AccountStandingRepository standingRepository() {
    return standingRepository;
  }

  public InMemoryStaffCohortPort cohortPort() {
    return cohortPort;
  }

  public LocalCanaryRoutingPolicy routingPolicy() {
    return routingPolicy;
  }

  public Stage6CanaryTelemetry telemetry() {
    return telemetry;
  }

  public Stage6AccountCommandService commandService() {
    return commandService;
  }

  /** A seeded {@code active@0} standing, exactly via the accepted W2-B bootstrap primitive. */
  public void seedActive(UUID userId) {
    standingRepository.bootstrapActive(userId, "stage6-local-harness-seed");
  }

  @Override
  public void close() {
    account.close();
  }
}
