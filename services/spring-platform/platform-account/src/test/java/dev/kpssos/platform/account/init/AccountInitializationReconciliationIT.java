package dev.kpssos.platform.account.init;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — read-only reconciliation between the authorized enumeration and
 * {@code AccountStanding} (§M12.2 / §M33). It reports gaps; it NEVER repairs and NEVER
 * transitions standing.
 */
class AccountInitializationReconciliationIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource backfill;
  private PostgresAccountInitializationStore store;
  private AccountInitializationRunner runner;
  private AccountInitializationReconciler reconciler;
  private JdbcClient admin;

  private static final AccountInitializationTelemetry TELEMETRY =
      new AccountInitializationTelemetry(OpenTelemetry.noop(), TestLoggers.noop());

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    backfill = p.backfillDataSource();
    store = new PostgresAccountInitializationStore(backfill.dataSource());
    runner = new AccountInitializationRunner(store, EnumerationBounds.small(), TELEMETRY);
    reconciler = new AccountInitializationReconciler(backfill, EnumerationBounds.small(), TELEMETRY);
    admin = JdbcClient.create(p.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (p != null) {
      p.close();
    }
  }

  private String snapshot() {
    return admin
        .sql(
            "SELECT coalesce(string_agg(user_id::text || ':' || standing || ':' || status_version, ',' ORDER BY user_id), '')"
                + " FROM account_lifecycle.account_standing")
        .query(String.class)
        .single();
  }

  private void seedStanding(UUID user, String standing) {
    admin
        .sql("INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (?::uuid, ?)")
        .params(user.toString(), standing)
        .update();
  }

  @Test // 29
  void aCleanPopulationHasZeroUnexplainedGaps() {
    SyntheticIdentityEnumeration source = SyntheticIdentityEnumeration.eligible(6);
    runner.run(BatchId.of("recon-clean"), SyntheticIdentityEnumeration.eligible(6), 3);

    ReconciliationReport report = reconciler.reconcile(source, 3);
    assertThat(report.clean()).isTrue();
    assertThat(report.enumeratedIdentities()).isEqualTo(6);
    assertThat(report.standingRows()).isEqualTo(6);
  }

  @Test // 30
  void aMissingEligibleIdentityIsReportedNotRepaired() {
    UUID initialized = SyntheticIdentityEnumeration.deterministicUuid(1);
    UUID missing = SyntheticIdentityEnumeration.deterministicUuid(2);
    seedStanding(initialized, "active");
    String before = snapshot();

    SyntheticIdentityEnumeration source =
        SyntheticIdentityEnumeration.builder().add(initialized, "active").add(missing, "active").build();
    ReconciliationReport report = reconciler.reconcile(source, 10);

    assertThat(report.gapCount(ReconciliationGapClass.ELIGIBLE_IDENTITY_MISSING_STANDING)).isEqualTo(1);
    assertThat(report.gapSubjects().get(ReconciliationGapClass.ELIGIBLE_IDENTITY_MISSING_STANDING))
        .containsExactly(missing);
    assertThat(snapshot()).as("reconciliation did not repair anything").isEqualTo(before);
  }

  @Test // 31
  void aTombstonedIdentityThatIsUnexpectedlyActiveIsFlaggedNotRepaired() {
    UUID tombstoned = SyntheticIdentityEnumeration.deterministicUuid(3);
    seedStanding(tombstoned, "active");
    String before = snapshot();

    SyntheticIdentityEnumeration source =
        SyntheticIdentityEnumeration.builder().add(tombstoned, "terminated").build();
    ReconciliationReport report = reconciler.reconcile(source, 10);

    assertThat(report.gapCount(ReconciliationGapClass.PROTECTED_IDENTITY_UNEXPECTEDLY_ACTIVE)).isEqualTo(1);
    assertThat(report.clean()).isFalse();
    assertThat(snapshot()).isEqualTo(before);
  }

  @Test // 32
  void anOversizedProviderPageFailsClosed() {
    assertThatThrownBy(
            () -> reconciler.reconcile(SyntheticIdentityEnumeration.eligible(10).oversizedFirstPage(3), 2))
        .isInstanceOfSatisfying(
            EnumerationValidationException.class,
            e -> assertThat(e.kind()).isEqualTo(EnumerationValidationException.Kind.PAGE_OVERSIZED));
  }

  @Test
  void aStandingRowWithNoEnumeratedIdentityIsReported() {
    UUID orphan = SyntheticIdentityEnumeration.deterministicUuid(99);
    seedStanding(orphan, "active");
    ReconciliationReport report = reconciler.reconcile(SyntheticIdentityEnumeration.eligible(2), 10);
    assertThat(report.gapCount(ReconciliationGapClass.STANDING_WITHOUT_ENUMERATED_IDENTITY)).isEqualTo(1);
  }

  @Test
  void contradictoryEnumerationDataIsReportedNotThrown() {
    UUID conflicted = SyntheticIdentityEnumeration.deterministicUuid(5);
    SyntheticIdentityEnumeration source =
        SyntheticIdentityEnumeration.builder()
            .add(SyntheticIdentityEnumeration.deterministicUuid(4), "active")
            .add(conflicted, "active")
            .add(conflicted, "terminated")
            .build();
    ReconciliationReport report = reconciler.reconcile(source, 10);
    assertThat(report.gapCount(ReconciliationGapClass.CONTRADICTORY_ENUMERATION_DATA)).isEqualTo(1);
  }

  @Test
  void aShrunkenPopulationAfterACompletedBatchIsFlaggedAsIncompleteTraversal() {
    runner.run(BatchId.of("recon-incomplete"), SyntheticIdentityEnumeration.eligible(5), 5);
    ReconciliationReport report = reconciler.reconcile(SyntheticIdentityEnumeration.eligible(3), 10);
    assertThat(report.gapCount(ReconciliationGapClass.INCOMPLETE_ENUMERATION_TRAVERSAL)).isEqualTo(2);
  }
}
