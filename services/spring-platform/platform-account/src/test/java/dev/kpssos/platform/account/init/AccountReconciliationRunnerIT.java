package dev.kpssos.platform.account.init;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.sdk.OpenTelemetrySdk;
import io.opentelemetry.sdk.metrics.SdkMeterProvider;
import io.opentelemetry.sdk.metrics.data.MetricData;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — Wave 2 gap S4: the bounded, disabled-by-default continuous-reconciliation
 * runner. A simulated dashboard delete (the identity disappears from the provider enumeration
 * while its standing remains) is DETECTED and signalled — and nothing is repaired.
 */
class AccountReconciliationRunnerIT {

  private static final Pattern UUID_SHAPE = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource backfill;
  private JdbcClient admin;
  private InMemoryMetricReader metrics;
  private AccountInitializationTelemetry telemetry;
  private AccountInitializationRunner backfillRunner;
  private AccountInitializationReconciler reconciler;

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    backfill = p.backfillDataSource();
    admin = JdbcClient.create(p.ownerConnection());
    metrics = InMemoryMetricReader.create();
    OpenTelemetry otel =
        OpenTelemetrySdk.builder().setMeterProvider(SdkMeterProvider.builder().registerMetricReader(metrics).build()).build();
    telemetry = new AccountInitializationTelemetry(otel, TestLoggers.noop());
    backfillRunner = new AccountInitializationRunner(new PostgresAccountInitializationStore(backfill.dataSource()), EnumerationBounds.small(), telemetry);
    reconciler = new AccountInitializationReconciler(backfill, EnumerationBounds.small(), telemetry);
  }

  @AfterEach
  void tearDown() {
    if (p != null) p.close();
  }

  private String snapshot() {
    return admin
        .sql(
            "SELECT coalesce(string_agg(user_id::text || ':' || standing || ':' || status_version, ',' ORDER BY user_id), '')"
                + " || '|' || (SELECT count(*) FROM account_lifecycle.account_standing_transition)"
                + " FROM account_lifecycle.account_standing")
        .query(String.class)
        .single();
  }

  private long counter(String name, String outcome) {
    Collection<MetricData> all = metrics.collectAllMetrics();
    return all.stream()
        .filter(m -> m.getName().equals(name))
        .flatMap(m -> m.getLongSumData().getPoints().stream())
        .filter(pt -> outcome == null || outcome.equals(pt.getAttributes().get(io.opentelemetry.api.common.AttributeKey.stringKey("outcome"))))
        .mapToLong(pt -> pt.getValue())
        .sum();
  }

  @Test
  void disabledByDefault_aDisabledRunnerTouchesNeitherTheSourceNorTheDatabase() {
    AuthorizedIdentityEnumeration exploding =
        (cursor, size) -> {
          throw new AssertionError("a disabled runner must not enumerate");
        };
    AccountReconciliationRunner runner =
        new AccountReconciliationRunner(reconciler, exploding, AccountReconciliationRunner.Settings.disabled(), telemetry);
    assertThat(AccountReconciliationRunner.Settings.disabled().enabled()).isFalse();
    assertThat(runner.runOnce().outcome()).isEqualTo(AccountReconciliationRunner.Outcome.DISABLED);
    assertThat(new AccountReconciliationRunner(reconciler, exploding, null, telemetry).runOnce().outcome())
        .isEqualTo(AccountReconciliationRunner.Outcome.DISABLED);
  }

  @Test
  void aCleanPopulationIsClean_andEmitsNoDivergence() {
    backfillRunner.run(BatchId.of("runner-clean"), SyntheticIdentityEnumeration.eligible(5), 2);
    AccountReconciliationRunner runner =
        new AccountReconciliationRunner(reconciler, SyntheticIdentityEnumeration.eligible(5), AccountReconciliationRunner.Settings.enabled(2), telemetry);

    AccountReconciliationRunner.RunResult result = runner.runOnce();

    assertThat(result.outcome()).isEqualTo(AccountReconciliationRunner.Outcome.CLEAN);
    assertThat(counter("account_lifecycle.reconciliation.divergence", null)).isZero();
    assertThat(counter("account_lifecycle.reconciliation.run", "clean")).isEqualTo(1);
  }

  @Test
  void aSimulatedDashboardDeleteIsDetectedAndSignalled_andNothingIsRepaired() {
    UUID kept = SyntheticIdentityEnumeration.deterministicUuid(1);
    UUID deletedInDashboard = SyntheticIdentityEnumeration.deterministicUuid(2);
    SyntheticIdentityEnumeration before =
        SyntheticIdentityEnumeration.builder().add(kept, "active").add(deletedInDashboard, "active").build();
    backfillRunner.run(BatchId.of("runner-dashboard"), before, 10);
    String stateBefore = snapshot();

    // the operator deletes one user in the provider dashboard: the provider stops enumerating it
    SyntheticIdentityEnumeration after = SyntheticIdentityEnumeration.builder().add(kept, "active").build();
    AccountReconciliationRunner runner =
        new AccountReconciliationRunner(reconciler, after, AccountReconciliationRunner.Settings.enabled(10), telemetry);

    AccountReconciliationRunner.RunResult result = runner.runOnce();
    AccountReconciliationRunner.RunResult again = runner.runOnce();

    assertThat(result.outcome()).isEqualTo(AccountReconciliationRunner.Outcome.DIVERGED);
    assertThat(result.report().gapCount(ReconciliationGapClass.STANDING_WITHOUT_ENUMERATED_IDENTITY)).isEqualTo(1);
    assertThat(result.report().gapSubjects().get(ReconciliationGapClass.STANDING_WITHOUT_ENUMERATED_IDENTITY)).containsExactly(deletedInDashboard);
    assertThat(result.report().gapCount(ReconciliationGapClass.INCOMPLETE_ENUMERATION_TRAVERSAL)).isEqualTo(1);
    assertThat(again.outcome()).as("still diverged — nothing was repaired in between").isEqualTo(AccountReconciliationRunner.Outcome.DIVERGED);
    assertThat(snapshot()).as("no standing created, transitioned or removed").isEqualTo(stateBefore);

    assertThat(counter("account_lifecycle.reconciliation.divergence", null)).isEqualTo(2);
    assertThat(counter("account_lifecycle.reconciliation.run", "diverged")).isEqualTo(2);
  }

  @Test
  void aProtectedIdentityThatIsUnexpectedlyActiveIsSignalled() {
    UUID tombstoned = SyntheticIdentityEnumeration.deterministicUuid(3);
    admin.sql("INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (?::uuid, 'active')").param(tombstoned.toString()).update();
    AccountReconciliationRunner runner =
        new AccountReconciliationRunner(
            reconciler, SyntheticIdentityEnumeration.builder().add(tombstoned, "terminated").build(), AccountReconciliationRunner.Settings.enabled(10), telemetry);
    AccountReconciliationRunner.RunResult result = runner.runOnce();
    assertThat(result.outcome()).isEqualTo(AccountReconciliationRunner.Outcome.DIVERGED);
    assertThat(result.report().gapCount(ReconciliationGapClass.PROTECTED_IDENTITY_UNEXPECTEDLY_ACTIVE)).isEqualTo(1);
  }

  @Test
  void aStructurallyBrokenEnumerationFailsClosedAsFailed_notAsClean() {
    AccountReconciliationRunner runner =
        new AccountReconciliationRunner(
            reconciler, SyntheticIdentityEnumeration.eligible(10).oversizedFirstPage(3), AccountReconciliationRunner.Settings.enabled(2), telemetry);
    AccountReconciliationRunner.RunResult result = runner.runOnce();
    assertThat(result.outcome()).isEqualTo(AccountReconciliationRunner.Outcome.FAILED);
    assertThat(result.failure()).isEqualTo(EnumerationValidationException.Kind.PAGE_OVERSIZED);
    assertThat(result.report()).isNull();
  }

  @Test
  void everyEmittedMetricAttributeIsBoundedAndCarriesNoIdentity() {
    UUID orphan = SyntheticIdentityEnumeration.deterministicUuid(77);
    admin.sql("INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (?::uuid, 'active')").param(orphan.toString()).update();
    new AccountReconciliationRunner(reconciler, SyntheticIdentityEnumeration.builder().add(SyntheticIdentityEnumeration.deterministicUuid(78), "active").build(), AccountReconciliationRunner.Settings.enabled(10), telemetry)
        .runOnce();

    Set<String> values =
        metrics.collectAllMetrics().stream()
            .flatMap(m -> m.getLongSumData().getPoints().stream())
            .flatMap(pt -> pt.getAttributes().asMap().values().stream())
            .map(String::valueOf)
            .collect(Collectors.toSet());
    for (String value : values) {
      assertThat(UUID_SHAPE.matcher(value).find()).as("metric attribute value %s", value).isFalse();
    }
    assertThat(values).isSubsetOf(
        List.of(
            "disabled", "clean", "diverged", "failed",
            "eligible_identity_missing_standing", "protected_identity_unexpectedly_active",
            "standing_without_enumerated_identity", "contradictory_enumeration_data", "incomplete_enumeration_traversal",
            "malformed_enumeration", "bootstrapped", "excluded_protected", "started", "resumed", "completed", "already_complete"));
  }
}
