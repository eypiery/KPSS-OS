package dev.kpssos.platform.examcatalog.scoring;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.examcatalog.CanonicalKpssExamSource;
import dev.kpssos.platform.examcatalog.ExamCatalogProvisioning;
import dev.kpssos.platform.examcatalog.ExamCatalogPublicationService;
import dev.kpssos.platform.examcatalog.ExamCatalogRepository;
import dev.kpssos.platform.examcatalog.ExamCatalogRuntimePrivilegeGuard;
import dev.kpssos.platform.examcatalog.ExamVersion;
import dev.kpssos.platform.examcatalog.PostgresExamCatalogRepository;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicy.RuleKind;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the W9-K Exam Catalog scoring policy end to end (WAVE9_EXECUTION_BRIEF §4 W9-K, T2a, D-W9-1):
 * V022 applied with the real migration set, the idempotent registration of the bundled KPSS v1 policy through the
 * runtime role, the immutability trigger, the public query ({@code totalQuestionCount = 120} for KPSS v1) and the
 * runtime privilege guard over the new table in both directions.
 */
class ExamScoringPolicyIT {

  private static ContextBoundDataSource runtime(ExamCatalogProvisioning p) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "exam-catalog", p.adminUrl, ExamCatalogProvisioning.SCHEMA, ExamCatalogProvisioning.RUNTIME_ROLE, ExamCatalogProvisioning.RUNTIME_PW, 4));
  }

  private static ExamCatalogRepository catalog(ContextBoundDataSource ds) {
    return new PostgresExamCatalogRepository(ds.dataSource(), new OutboxStore(ds.jdbc(), new ObjectMapper()));
  }

  private static ExamVersion publishKpssV1(ExamCatalogRepository catalog) {
    return new ExamCatalogPublicationService(catalog, new CanonicalKpssExamSource(new ObjectMapper())).importFromExamSource("w9k-it");
  }

  private static ExamScoringPolicy kpssV1Policy() {
    return BundledScoringPolicySource.kpssV1(new ObjectMapper()).load();
  }

  private static long policyRows(ExamCatalogProvisioning p) {
    return JdbcClient.create(p.ownerConnection()).sql("SELECT count(*) FROM exam_catalog.exam_scoring_policy").query(Long.class).single();
  }

  @Test
  void registeringTheKpssV1PolicyTwiceWritesExactlyOneRowAndTheQueryAnswersIt() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      ExamCatalogRepository catalog = catalog(runtime);
      ExamVersion version = publishKpssV1(catalog);
      PostgresExamScoringPolicyRepository policies = new PostgresExamScoringPolicyRepository(runtime.dataSource());
      ExamScoringPolicyRegistration registration = new ExamScoringPolicyRegistration(catalog, policies);
      ExamScoringPolicy policy = kpssV1Policy();
      assertThat(policy.examVersionId()).isEqualTo(version.id()).isEqualTo(ExamScoringPolicyTest.KPSS_V1_EXAM_VERSION_ID);

      assertThat(registration.register(policy)).isEqualTo(ExamScoringPolicyRegistration.Outcome.REGISTERED);
      assertThat(registration.register(kpssV1Policy())).isEqualTo(ExamScoringPolicyRegistration.Outcome.ALREADY_REGISTERED);
      assertThat(policyRows(p)).isEqualTo(1);

      var row =
          JdbcClient.create(p.ownerConnection())
              .sql("SELECT id::text, rule_kind, wrong_answers_per_deduction, net_scale, policy_hash, provenance FROM exam_catalog.exam_scoring_policy")
              .query()
              .singleRow();
      assertThat(row.get("id")).isEqualTo(ExamScoringPolicyTest.KPSS_V1_POLICY_ID.toString());
      assertThat(row.get("rule_kind")).isEqualTo("NET_WRONG_PENALTY");
      assertThat(((Number) row.get("wrong_answers_per_deduction")).intValue()).isEqualTo(4);
      assertThat(((Number) row.get("net_scale")).intValue()).isEqualTo(2);
      assertThat(row.get("policy_hash")).isEqualTo(ExamScoringPolicyTest.KPSS_V1_POLICY_HASH);
      assertThat(row.get("provenance")).isEqualTo(ExamScoringPolicyTest.KPSS_V1_PROVENANCE);

      ExamScoringPolicyQuery query = new ExamScoringPolicyQuery(policies, catalog);
      ExamScoringPolicyQuery.Result result = query.find(version.id()).orElseThrow();
      assertThat(result.policy()).isEqualTo(policy);
      assertThat(result.totalQuestionCount()).isEqualTo(120);
    }
  }

  @Test
  void concurrentRegistrationsStillWriteOneRow() throws Exception {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      ExamCatalogRepository catalog = catalog(runtime);
      publishKpssV1(catalog);
      ExamScoringPolicyRegistration registration =
          new ExamScoringPolicyRegistration(catalog, new PostgresExamScoringPolicyRepository(runtime.dataSource()));

      ExecutorService pool = Executors.newFixedThreadPool(4);
      try {
        List<Callable<ExamScoringPolicyRegistration.Outcome>> calls = new ArrayList<>();
        for (int i = 0; i < 4; i++) calls.add(() -> registration.register(kpssV1Policy()));
        List<ExamScoringPolicyRegistration.Outcome> outcomes = new ArrayList<>();
        for (Future<ExamScoringPolicyRegistration.Outcome> f : pool.invokeAll(calls)) outcomes.add(f.get());
        assertThat(outcomes).containsOnlyOnce(ExamScoringPolicyRegistration.Outcome.REGISTERED);
      } finally {
        pool.shutdownNow();
      }
      assertThat(policyRows(p)).isEqualTo(1);
    }
  }

  @Test
  void aRegisteredPolicyIsImmutableEvenForTheMigrationOwner() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      ExamCatalogRepository catalog = catalog(runtime);
      publishKpssV1(catalog);
      new ExamScoringPolicyRegistration(catalog, new PostgresExamScoringPolicyRepository(runtime.dataSource())).register(kpssV1Policy());
      JdbcClient owner = JdbcClient.create(p.ownerConnection());

      assertThatThrownBy(() -> owner.sql("UPDATE exam_catalog.exam_scoring_policy SET wrong_answers_per_deduction = 3").update())
          .hasStackTraceContaining("immutable once published");
      assertThatThrownBy(() -> owner.sql("DELETE FROM exam_catalog.exam_scoring_policy").update())
          .hasStackTraceContaining("immutable once published");
      assertThat(policyRows(p)).isEqualTo(1);
    }
  }

  @Test
  void theV022ChecksRefuseOutOfRangeRows() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      ExamVersion version = publishKpssV1(catalog(runtime));
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      String insert =
          "INSERT INTO exam_catalog.exam_scoring_policy"
              + " (id, exam_version_id, rule_kind, wrong_answers_per_deduction, net_scale, policy_hash, provenance)"
              + " VALUES (?::uuid, ?::uuid, ?, ?, ?, ?, ?)";
      String hash = "a".repeat(64);
      Object[][] bad = {
        {"RAW_CORRECT", 4, 2, hash, "x", "chk_exam_scoring_policy_rule_kind"},
        {"NET_WRONG_PENALTY", 0, 2, hash, "x", "chk_exam_scoring_policy_wrong_answers_per_deduction"},
        {"NET_WRONG_PENALTY", 4, 3, hash, "x", "chk_exam_scoring_policy_net_scale"},
        {"NET_WRONG_PENALTY", 4, 2, "A".repeat(64), "x", "chk_exam_scoring_policy_hash"},
        {"NET_WRONG_PENALTY", 4, 2, hash, "", "chk_exam_scoring_policy_provenance"},
      };
      for (Object[] row : bad) {
        assertThatThrownBy(
                () ->
                    owner.sql(insert)
                        .params(UUID.randomUUID().toString(), version.id().toString(), row[0], row[1], row[2], row[3], row[4])
                        .update())
            .as("CHECK %s", row[5])
            .hasStackTraceContaining((String) row[5]);
      }
      assertThatThrownBy(
              () ->
                  owner.sql(insert)
                      .params(UUID.randomUUID().toString(), UUID.randomUUID().toString(), "NET_WRONG_PENALTY", 4, 2, hash, "x")
                      .update())
          .as("the policy must reference a published exam version")
          .hasStackTraceContaining("exam_scoring_policy_exam_version_id_fkey");
    }
  }

  @Test
  void anUnknownExamVersionAnswersEmptyAndAVersionWithoutPolicyAnswersEmpty() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      ExamCatalogRepository catalog = catalog(runtime);
      ExamVersion version = publishKpssV1(catalog);
      ExamScoringPolicyQuery query = new ExamScoringPolicyQuery(new PostgresExamScoringPolicyRepository(runtime.dataSource()), catalog);

      assertThat(query.find(UUID.randomUUID())).isEmpty();
      assertThat(query.find(version.id())).isEmpty();
    }
  }

  @Test
  void registrationIsRefusedWhenTheExamVersionIsNotPublished() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      ExamScoringPolicyRegistration registration =
          new ExamScoringPolicyRegistration(catalog(runtime), new PostgresExamScoringPolicyRepository(runtime.dataSource()));

      assertThatThrownBy(() -> registration.register(kpssV1Policy()))
          .isInstanceOfSatisfying(
              ExamScoringPolicyRegistrationException.class,
              e -> assertThat(e.reason()).isEqualTo(ExamScoringPolicyRegistrationException.Reason.EXAM_VERSION_ABSENT));
      assertThat(policyRows(p)).isZero();
    }
  }

  @Test
  void aDifferentPolicyForAnAlreadyCoveredVersionIsRefusedAndTheRowStays() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      ExamCatalogRepository catalog = catalog(runtime);
      ExamVersion version = publishKpssV1(catalog);
      PostgresExamScoringPolicyRepository policies = new PostgresExamScoringPolicyRepository(runtime.dataSource());
      ExamScoringPolicyRegistration registration = new ExamScoringPolicyRegistration(catalog, policies);
      registration.register(kpssV1Policy());

      ExamScoringPolicy different = ExamScoringPolicy.of(version.id(), RuleKind.NET_WRONG_PENALTY, 3, 2, ExamScoringPolicyTest.KPSS_V1_PROVENANCE);
      assertThatThrownBy(() -> registration.register(different))
          .isInstanceOfSatisfying(
              ExamScoringPolicyRegistrationException.class,
              e -> assertThat(e.reason()).isEqualTo(ExamScoringPolicyRegistrationException.Reason.CONFLICTING_POLICY));
      assertThat(policies.findByExamVersionId(version.id())).contains(kpssV1Policy());
      assertThat(policyRows(p)).isEqualTo(1);
    }
  }

  @Test
  void aTamperedRowFailsClosedOnRead() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      ExamCatalogRepository catalog = catalog(runtime);
      ExamVersion version = publishKpssV1(catalog);
      // A row whose hash does not match its content (written by the owner, bypassing the application).
      JdbcClient.create(p.ownerConnection())
          .sql(
              "INSERT INTO exam_catalog.exam_scoring_policy"
                  + " (id, exam_version_id, rule_kind, wrong_answers_per_deduction, net_scale, policy_hash, provenance)"
                  + " VALUES (?::uuid, ?::uuid, 'NET_WRONG_PENALTY', 3, 2, ?, ?)")
          .params(
              ExamScoringPolicyTest.KPSS_V1_POLICY_ID.toString(),
              version.id().toString(),
              ExamScoringPolicyTest.KPSS_V1_POLICY_HASH,
              ExamScoringPolicyTest.KPSS_V1_PROVENANCE)
          .update();
      ExamScoringPolicyQuery query = new ExamScoringPolicyQuery(new PostgresExamScoringPolicyRepository(runtime.dataSource()), catalog);

      assertThatThrownBy(() -> query.find(version.id())).hasStackTraceContaining("policyHash does not match");
    }
  }

  @Test
  void theStartupGuardAcceptsTheCanonicalBoundaryIncludingTheScoringPolicyTable() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      assertThatCode(() -> new ExamCatalogRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
    }
  }

  @Test
  void theStartupGuardFailsClosedForAnOverPrivilegedRoleOnTheScoringPolicyTable() {
    for (String privilege : new String[] {"UPDATE", "DELETE"}) {
      try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
          ContextBoundDataSource runtime = runtime(p)) {
        String extra = "GRANT " + privilege + " ON exam_catalog.exam_scoring_policy TO " + ExamCatalogProvisioning.RUNTIME_ROLE;
        JdbcClient.create(p.ownerConnection()).sql(extra).update();

        assertThatThrownBy(() -> new ExamCatalogRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce())
            .as("over-privilege must fail closed: %s", extra)
            .isInstanceOf(PlatformConfigurationException.class);
      }
    }
  }

  @Test
  void theStartupGuardFailsClosedForAnUnderPrivilegedRoleOnTheScoringPolicyTable() {
    for (String privilege : new String[] {"SELECT", "INSERT"}) {
      try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
          ContextBoundDataSource runtime = runtime(p)) {
        String less = "REVOKE " + privilege + " ON exam_catalog.exam_scoring_policy FROM " + ExamCatalogProvisioning.RUNTIME_ROLE;
        JdbcClient.create(p.ownerConnection()).sql(less).update();

        assertThatThrownBy(() -> new ExamCatalogRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce())
            .as("under-privilege must fail closed: %s", less)
            .isInstanceOf(PlatformConfigurationException.class);
      }
    }
  }
}
