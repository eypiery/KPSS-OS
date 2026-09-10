package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.account.init.AccountInitializationReconciler;
import dev.kpssos.platform.account.init.AccountInitializationTelemetry;
import dev.kpssos.platform.account.init.AuthorizedIdentityEnumeration;
import dev.kpssos.platform.account.init.EnumerationBounds;
import dev.kpssos.platform.account.init.EnumerationPage;
import dev.kpssos.platform.account.init.EnumerationRecord;
import dev.kpssos.platform.account.init.ReconciliationGapClass;
import dev.kpssos.platform.account.init.ReconciliationReport;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — after a local {@code account.registered} drain the W2-C reconciler
 * (READ-ONLY, unchanged) reports shadow parity: every enumerated eligible identity has a
 * standing, and it repairs nothing.
 */
class AccountRegistrationShadowReconciliationIT {

  private AccountLifecycleProvisioning account;
  private ShadowBackboneHarness harness;
  private JdbcClient admin;

  @BeforeEach
  void setUp() {
    account = AccountLifecycleProvisioning.migrated();
    harness = new ShadowBackboneHarness();
    admin = JdbcClient.create(account.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (harness != null) {
      harness.close();
    }
    if (account != null) {
      account.close();
    }
  }

  private String standingSnapshot() {
    return admin
        .sql(
            "SELECT coalesce(string_agg(user_id::text || ':' || standing, ',' ORDER BY user_id), '')"
                + " FROM account_lifecycle.account_standing")
        .query(String.class)
        .single();
  }

  /** A trivial single-page authorized enumeration listing the given users as baseline-active. */
  private static AuthorizedIdentityEnumeration enumerationOf(List<UUID> activeUsers) {
    return (cursor, pageSize) -> {
      if (cursor != null) {
        return new EnumerationPage(List.of(), null);
      }
      List<EnumerationRecord> records = new ArrayList<>();
      activeUsers.forEach(u -> records.add(new EnumerationRecord(u.toString(), "active")));
      return new EnumerationPage(records, null);
    };
  }

  @Test // 32 + 35
  void reconciliationAfterAnEventDrainReportsParityAndRepairsNothing() {
    List<UUID> users =
        List.of(
            RegistrationEventFixtures.deterministicUser(70),
            RegistrationEventFixtures.deterministicUser(71),
            RegistrationEventFixtures.deterministicUser(72));
    users.forEach(u -> harness.publish(RegistrationEventFixtures.registered(u)));

    RegistrationShadowConsumer consumer =
        new RegistrationShadowConsumer(
            harness.reader(),
            new RegistrationEventValidator(new ObjectMapper()),
            new PostgresAccountRegistrationShadowStore(account.runtimeDataSource().dataSource()),
            new AccountRegistrationShadowTelemetry(OpenTelemetry.noop(), TestLoggers.noop()));
    consumer.drainToQuiescence(10, 5);

    String before = standingSnapshot();

    ContextBoundDataSource backfillDs = account.backfillDataSource();
    AccountInitializationReconciler reconciler =
        new AccountInitializationReconciler(
            backfillDs,
            EnumerationBounds.small(),
            new AccountInitializationTelemetry(OpenTelemetry.noop(), TestLoggers.noop()));

    ReconciliationReport report = reconciler.reconcile(enumerationOf(users), 10);

    assertThat(report.clean()).as("every enumerated eligible identity has a shadow standing").isTrue();
    assertThat(report.enumeratedIdentities()).isEqualTo(3);
    assertThat(report.standingRows()).isEqualTo(3);
    assertThat(report.gapCount(ReconciliationGapClass.ELIGIBLE_IDENTITY_MISSING_STANDING)).isZero();

    assertThat(standingSnapshot()).as("reconciliation is read-only — it repaired nothing").isEqualTo(before);
  }

  @Test // 32 — a missing eligible identity is reported (not repaired)
  void reconciliationReportsAnEnumeratedIdentityThatTheShadowHasNotSeen() {
    UUID seen = RegistrationEventFixtures.deterministicUser(73);
    UUID unseen = RegistrationEventFixtures.deterministicUser(74);
    harness.publish(RegistrationEventFixtures.registered(seen));

    new RegistrationShadowConsumer(
            harness.reader(),
            new RegistrationEventValidator(new ObjectMapper()),
            new PostgresAccountRegistrationShadowStore(account.runtimeDataSource().dataSource()),
            new AccountRegistrationShadowTelemetry(OpenTelemetry.noop(), TestLoggers.noop()))
        .drainOnce(10);

    String before = standingSnapshot();
    AccountInitializationReconciler reconciler =
        new AccountInitializationReconciler(
            account.backfillDataSource(),
            EnumerationBounds.small(),
            new AccountInitializationTelemetry(OpenTelemetry.noop(), TestLoggers.noop()));

    ReconciliationReport report = reconciler.reconcile(enumerationOf(List.of(seen, unseen)), 10);

    assertThat(report.gapCount(ReconciliationGapClass.ELIGIBLE_IDENTITY_MISSING_STANDING)).isEqualTo(1);
    assertThat(standingSnapshot()).isEqualTo(before);
  }
}
