package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.contracts.generated.EnrichedEventEnvelope;
import dev.kpssos.platform.account.AccountStandingRepository;
import dev.kpssos.platform.account.PostgresAccountStandingRepository;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.assessment.snapshot.AssessmentPinningConfiguration;
import dev.kpssos.platform.app.assessment.snapshot.AssessmentPinningLifecycle;
import dev.kpssos.platform.assessment.AssessmentSchema;
import dev.kpssos.platform.assessment.application.AttemptModel;
import dev.kpssos.platform.assessment.application.AttemptRefusal;
import dev.kpssos.platform.assessment.application.AttemptRefusedException;
import dev.kpssos.platform.assessment.application.AttemptService;
import dev.kpssos.platform.assessment.domain.grading.SectionTally;
import dev.kpssos.platform.curriculum.CanonicalJsonCurriculumSource;
import dev.kpssos.platform.curriculum.CurriculumPublicationService;
import dev.kpssos.platform.curriculum.PostgresCurriculumRegistryRepository;
import dev.kpssos.platform.examcatalog.CanonicalKpssExamSource;
import dev.kpssos.platform.examcatalog.ExamCatalogPublicationService;
import dev.kpssos.platform.examcatalog.PostgresExamCatalogRepository;
import dev.kpssos.platform.examcatalog.scoring.BundledScoringPolicySource;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyRegistration;
import dev.kpssos.platform.examcatalog.scoring.PostgresExamScoringPolicyRepository;
import dev.kpssos.platform.foundation.outbox.NeutralEnvelopes;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import dev.kpssos.platform.preparation.BaselineMigrationService;
import dev.kpssos.platform.preparation.BaselineTarget;
import dev.kpssos.platform.preparation.ConfirmedLearner;
import dev.kpssos.platform.preparation.LegacyLearnerStateDataset;
import dev.kpssos.platform.preparation.PostgresPreparationRepository;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * W9-X Steps 6 &amp; 7 (WAVE9_EXECUTION_BRIEF §4 "W9-X"):
 *
 * <ul>
 *   <li><b>Step 6 — Question Bank outage:</b> {@code kpss_question_bank_secure} and {@code kpss_question_bank_app} set to
 *       {@code NOLOGIN}, all Question Bank sessions terminated, {@code QuestionArtifactDeriver.derive(...)} throws. Pinned
 *       questions still start, record answers, submit, grade deterministically, and write {@code
 *       assessment.attempt.completed} into {@code assessment.platform_outbox}; starting a fresh attempt with an
 *       un-pinned Question Bank version is refused with {@link AttemptRefusal#QUESTION_NOT_PINNED}.
 *   <li><b>Step 7 — Privilege isolation:</b> Assessment runtime, grader, backfill, and pinning backbone reader pools hold
 *       no {@code USAGE} or {@code SELECT} on schema {@code question_bank} (and runtime/backfill hold no readable column on
 *       {@code assessment.grading_key}).
 * </ul>
 */
class Wave9AssessmentOutageIT {

  private static final String PLATFORM_DB = "w9x_outage_platform";
  private static final String BACKBONE_DB = "w9x_outage_backbone";

  private static final String ASSESSMENT_ROLE = AssessmentSchema.RUNTIME_ROLE;
  private static final String ASSESSMENT_GRADER_ROLE = AssessmentSchema.GRADER_ROLE;
  private static final String ASSESSMENT_BACKFILL_ROLE = AssessmentSchema.BACKFILL_ROLE;
  private static final String QB_ROLE = "kpss_question_bank_app";
  private static final String QB_SECURE_ROLE = "kpss_question_bank_secure";
  private static final String KE_ROLE = "kpss_knowledge_engine_app";
  private static final String EXAM_CATALOG_ROLE = "kpss_exam_catalog_app";
  private static final String PREPARATION_ROLE = "kpss_preparation_app";
  private static final String CURRICULUM_ROLE = "kpss_curriculum_registry_app";
  private static final String ACCOUNT_ROLE = "kpss_account_lifecycle_app";
  private static final String BB_READER_ROLE = "kpss_w9x_outage_bb_reader";

  private static final String ROLE_PW = "syn_w9x_outage_pw"; // synthetic — never a real secret
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final UUID LEARNER_ID = UUID.fromString("9a000000-0000-4000-8000-000000009601");
  private static final int PINNED_BATCH = 10;

  private static PostgreSQLContainer<?> db;

  @AfterAll
  static void teardown() {
    if (db != null) {
      db.stop();
    }
  }

  @Test
  void pinnedQuestionsGradeUnderQuestionBankOutageAndAssessmentHasNoQuestionBankAccess() throws Exception {
    db =
        new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
            .withDatabaseName("postgres")
            .withUsername("w9x_admin")
            .withPassword("w9x_admin_pw");
    db.start();

    createRoles();
    exec(urlOf("postgres"), "CREATE DATABASE " + PLATFORM_DB);
    exec(urlOf("postgres"), "CREATE DATABASE " + BACKBONE_DB);
    String platformJdbc = urlOf(PLATFORM_DB);
    String backboneJdbc = urlOf(BACKBONE_DB);

    try (HikariDataSource admin = adminPool(platformJdbc)) {
      Flyway.configure()
          .dataSource(admin)
          .locations("classpath:db/migration")
          .table("flyway_schema_history")
          .cleanDisabled(true)
          .validateMigrationNaming(true)
          .load()
          .migrate();
    }
    try (HikariDataSource bbAdmin = adminPool(backboneJdbc)) {
      new PostgresEventBackbone(bbAdmin, JSON);
    }
    exec(backboneJdbc, "GRANT CONNECT ON DATABASE " + BACKBONE_DB + " TO " + BB_READER_ROLE);
    exec(backboneJdbc, "GRANT USAGE ON SCHEMA public TO " + BB_READER_ROLE);
    exec(backboneJdbc, "GRANT SELECT ON platform_event_backbone TO " + BB_READER_ROLE);

    seedPrerequisites(platformJdbc);

    Map<String, String> props = appProperties(platformJdbc, backboneJdbc);
    try (ConfigurableApplicationContext context = startApp(props)) {
      // Relay only the first PINNED_BATCH Question Bank outbox envelopes so the pool holds BOTH pinned and un-pinned
      // published Question Bank versions inside the same platform database.
      List<UUID> importedVersions =
          queryUuidList(
              platformJdbc,
              "SELECT id FROM question_bank.question_version ORDER BY id");
      assertThat(importedVersions.size()).isGreaterThan(PINNED_BATCH);

      List<OutboxEnvelope> qbOutbox = loadQbOutbox(platformJdbc, PINNED_BATCH);
      assertThat(qbOutbox).hasSize(PINNED_BATCH);
      try (HikariDataSource bbAdmin = adminPool(backboneJdbc)) {
        PostgresEventBackbone backbone = new PostgresEventBackbone(bbAdmin, JSON);
        for (OutboxEnvelope envelope : qbOutbox) {
          backbone.publish(envelope);
        }
      }

      long deadline = System.nanoTime() + 30_000_000_000L;
      while (count(platformJdbc, "SELECT count(*) FROM assessment.pinned_question") < PINNED_BATCH
          && System.nanoTime() < deadline) {
        Thread.sleep(100);
      }
      assertThat(count(platformJdbc, "SELECT count(*) FROM assessment.pinned_question")).isEqualTo(PINNED_BATCH);
      assertThat(count(platformJdbc, "SELECT count(*) FROM assessment.grading_key")).isEqualTo(PINNED_BATCH);
      assertThat(count(platformJdbc, "SELECT count(*) FROM assessment.pin_incident")).isZero();

      // Stop background pinning polling before dropping QB roles so logs/threads stay quiet during outage assertions.
      context.getBean(AssessmentPinningLifecycle.class).stop();

      List<UUID> pinnedIds =
          queryUuidList(platformJdbc, "SELECT question_version_id FROM assessment.pinned_question ORDER BY question_version_id");
      UUID unpinnedPublishedId =
          importedVersions.stream().filter(id -> !pinnedIds.contains(id)).findFirst().orElseThrow();

      // Fetch expected correct options BEFORE outage via secure deriver, solely to compute independent assertion.
      QuestionArtifactDeriver deriver = context.getBean("questionBankArtifactDeriver", QuestionArtifactDeriver.class);
      UUID firstPinned = pinnedIds.get(0);
      UUID firstCorrectOption = deriver.derive(firstPinned).orElseThrow().grading().correctOptionId();

      // ---- Step 7 (while pools are active): verify strict Question Bank isolation on every Assessment pool ----
      assertQuestionBankIsolated(
          context.getBean(AssessmentPinningConfiguration.ASSESSMENT_RUNTIME_POOL, ContextBoundDataSource.class).dataSource(),
          true);
      assertQuestionBankIsolated(
          context.getBean("assessmentGradingDataSource", ContextBoundDataSource.class).dataSource(), false);
      assertQuestionBankIsolated(
          context.getBean("assessmentBackfillDataSource", ContextBoundDataSource.class).dataSource(), true);
      assertQuestionBankIsolated(context.getBean(AssessmentPinningConfiguration.READER_POOL, DataSource.class), false);

      // ---- Step 6: take Question Bank DOWN hard ----
      exec(platformJdbc, "ALTER ROLE " + QB_SECURE_ROLE + " NOLOGIN");
      exec(platformJdbc, "ALTER ROLE " + QB_ROLE + " NOLOGIN");
      exec(
          platformJdbc,
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename IN (?, ?)",
          QB_SECURE_ROLE,
          QB_ROLE);
      long killDeadline = System.nanoTime() + 10_000_000_000L;
      while (count(
                  platformJdbc,
                  "SELECT count(*) FROM pg_stat_activity WHERE usename IN (?, ?)",
                  QB_SECURE_ROLE,
                  QB_ROLE)
              > 0
          && System.nanoTime() < killDeadline) {
        Thread.sleep(50);
      }
      assertThat(
              count(
                  platformJdbc,
                  "SELECT count(*) FROM pg_stat_activity WHERE usename IN (?, ?)",
                  QB_SECURE_ROLE,
                  QB_ROLE))
          .as("no Question Bank session remains alive during outage")
          .isZero();

      // Confirm the outage is real on the QB deriver itself.
      assertThatThrownBy(() -> deriver.derive(firstPinned))
          .as("Question Bank deriver fails while QB roles are NOLOGIN")
          .isInstanceOf(RuntimeException.class);

      // Un-pinned published QB question start is refused with QUESTION_NOT_PINNED.
      AttemptService attemptService = context.getBean(AttemptService.class);
      assertThatThrownBy(() -> attemptService.start(LEARNER_ID, List.of(unpinnedPublishedId)))
          .as("un-pinned Question Bank version cannot start an attempt")
          .isInstanceOfSatisfying(
              AttemptRefusedException.class, e -> assertThat(e.refusal()).isEqualTo(AttemptRefusal.QUESTION_NOT_PINNED));

      // Pinned questions still start, recordAnswer, submit, grade deterministically, and write attempt.completed outbox.
      List<UUID> attemptQuestions = pinnedIds.subList(0, 3);
      AttemptModel.AttemptView started = attemptService.start(LEARNER_ID, attemptQuestions);
      assertThat(started.questions()).hasSize(3);

      // 1 right (using pre-outage derived key), 1 wrong, 1 blank -> net = 1 - 0.25 = 0.75 across KPSS v1.
      AttemptModel.ViewQuestion q1 =
          started.questions().stream()
              .filter(q -> q.questionVersionId().equals(firstPinned))
              .findFirst()
              .orElseThrow();
      AttemptModel.ViewQuestion q2 =
          started.questions().stream()
              .filter(q -> !q.questionVersionId().equals(firstPinned))
              .findFirst()
              .orElseThrow();
      UUID q2Correct =
          queryUuidList(
                  platformJdbc,
                  "SELECT correct_option_id FROM assessment.grading_key WHERE question_version_id = ?::uuid",
                  q2.questionVersionId().toString())
              .get(0);
      List<UUID> q2Options = new ArrayList<>();
      for (JsonNode opt : JSON.readTree(q2.snapshotJson()).path("options")) {
        q2Options.add(UUID.fromString(opt.path("id").asText()));
      }
      UUID q2Wrong = q2Options.stream().filter(opt -> !opt.equals(q2Correct)).findFirst().orElseThrow();

      attemptService.recordAnswer(LEARNER_ID, started.attemptId(), q1.questionVersionId(), firstCorrectOption);
      attemptService.recordAnswer(LEARNER_ID, started.attemptId(), q2.questionVersionId(), q2Wrong);

      AttemptModel.AttemptResult result = attemptService.submit(LEARNER_ID, started.attemptId());
      int totalCorrect = result.sections().stream().mapToInt(SectionTally::correct).sum();
      int totalWrong = result.sections().stream().mapToInt(SectionTally::wrong).sum();
      int totalBlank = result.sections().stream().mapToInt(SectionTally::blank).sum();
      BigDecimal totalNet = result.sections().stream().map(SectionTally::net).reduce(BigDecimal.ZERO, BigDecimal::add);
      assertThat(totalCorrect).isEqualTo(1);
      assertThat(totalWrong).isEqualTo(1);
      assertThat(totalBlank).isEqualTo(1);
      assertThat(totalNet).isEqualByComparingTo(new BigDecimal("0.75"));
      assertThat(
              count(
                  platformJdbc,
                  "SELECT count(*) FROM assessment.platform_outbox WHERE event_type = 'assessment.attempt.completed' AND aggregate_id = ?",
                  started.attemptId().toString()))
          .isEqualTo(1);
    }
  }

  private static void assertQuestionBankIsolated(DataSource pool, boolean verifyNoGradingKeySelect) {
    JdbcClient jdbc = JdbcClient.create(pool);
    Boolean qbSchemaExists =
        jdbc.sql("SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'question_bank')")
            .query(Boolean.class)
            .single();
    if (Boolean.TRUE.equals(qbSchemaExists)) {
      Boolean hasQbUsage =
          jdbc.sql("SELECT has_schema_privilege(current_user, 'question_bank', 'USAGE')").query(Boolean.class).single();
      assertThat(hasQbUsage).as("pool user must not hold USAGE on question_bank").isFalse();
    }

    assertThatThrownBy(() -> jdbc.sql("SELECT count(*) FROM question_bank.question_version").query(Long.class).single())
        .as("pool user cannot SELECT question_bank.question_version")
        .isInstanceOf(DataAccessException.class);
    assertThatThrownBy(
            () -> jdbc.sql("SELECT count(*) FROM question_bank.question_version_secret").query(Long.class).single())
        .as("pool user cannot SELECT question_bank.question_version_secret")
        .isInstanceOf(DataAccessException.class);

    if (verifyNoGradingKeySelect) {
      assertThatThrownBy(
              () -> jdbc.sql("SELECT correct_option_id FROM assessment.grading_key LIMIT 1").query(String.class).list())
          .as("runtime/backfill pool cannot read assessment.grading_key.correct_option_id")
          .isInstanceOf(DataAccessException.class);
    }
  }

  private static void seedPrerequisites(String platformJdbc) throws Exception {
    try (ContextBoundDataSource curriculumDs =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec("curriculum-registry", platformJdbc, "curriculum_registry", CURRICULUM_ROLE, ROLE_PW, 2))) {
      new CurriculumPublicationService(
              new PostgresCurriculumRegistryRepository(curriculumDs.dataSource(), new OutboxStore(curriculumDs.jdbc(), JSON)),
              new CanonicalJsonCurriculumSource(JSON))
          .importFromLegacySource("w9x-outage");
    }
    try (ContextBoundDataSource examCatalogDs =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec("exam-catalog", platformJdbc, "exam_catalog", EXAM_CATALOG_ROLE, ROLE_PW, 2))) {
      var repo = new PostgresExamCatalogRepository(examCatalogDs.dataSource(), new OutboxStore(examCatalogDs.jdbc(), JSON));
      new ExamCatalogPublicationService(repo, new CanonicalKpssExamSource(JSON)).importFromExamSource("w9x-outage");
      new ExamScoringPolicyRegistration(repo, new PostgresExamScoringPolicyRepository(examCatalogDs.dataSource()))
          .register(BundledScoringPolicySource.kpssV1(JSON).load());
    }
    try (ContextBoundDataSource accountDs =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec("account-lifecycle", platformJdbc, "account_lifecycle", ACCOUNT_ROLE, ROLE_PW, 2))) {
      AccountStandingRepository standings = new PostgresAccountStandingRepository(accountDs.dataSource());
      standings.bootstrapActive(LEARNER_ID, "w9x-outage");
    }
    try (ContextBoundDataSource prepDs =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec("preparation", platformJdbc, "preparation", PREPARATION_ROLE, ROLE_PW, 2))) {
      var repo = new PostgresPreparationRepository(prepDs.dataSource(), new OutboxStore(prepDs.jdbc(), JSON));
      new BaselineMigrationService(repo, BaselineTarget.KPSS_V1, Clock.systemUTC())
          .run(
              (after, limit) -> {
                if (after == null) {
                  return List.of(new ConfirmedLearner(LEARNER_ID, Set.of(LegacyLearnerStateDataset.EXAMS)));
                }
                return List.of();
              },
              10);
    }
  }

  private static Map<String, String> appProperties(String platformJdbc, String backboneJdbc) {
    Map<String, String> p = new LinkedHashMap<>();
    p.put("server.port", "0");
    p.put("spring.datasource.url", platformJdbc);
    p.put("spring.datasource.username", db.getUsername());
    p.put("spring.datasource.password", db.getPassword());
    p.put("spring.datasource.hikari.maximum-pool-size", "2");
    p.put("spring.datasource.hikari.minimum-idle", "0");
    p.put("kpss.platform.environment", "test");
    p.put("kpss.platform.auth.jwks-uri", "https://kpss-os.test/jwks.json");
    p.put("kpss.platform.auth.issuer", JwksTestFixture.ISSUER);
    p.put("kpss.platform.auth.audience", JwksTestFixture.AUDIENCE);

    ds(p, "kpss.platform.assessment.datasource", platformJdbc, ASSESSMENT_ROLE);
    ds(p, "kpss.platform.assessment.grading-datasource", platformJdbc, ASSESSMENT_GRADER_ROLE);
    ds(p, "kpss.platform.assessment.backfill-datasource", platformJdbc, ASSESSMENT_BACKFILL_ROLE);
    ds(p, "kpss.platform.assessment.pinning.backbone-reader-datasource", backboneJdbc, BB_READER_ROLE);
    p.put("kpss.platform.assessment.pinning.enabled", "true");

    ds(p, "kpss.platform.questionbank.datasource", platformJdbc, QB_ROLE);
    ds(p, "kpss.platform.questionbank.secure-datasource", platformJdbc, QB_SECURE_ROLE);
    p.put("kpss.platform.questionbank.datasource.max-pool-size", "1");
    p.put("kpss.platform.questionbank.datasource.connect-timeout-seconds", "1");
    p.put("kpss.platform.questionbank.secure-datasource.max-pool-size", "1");
    p.put("kpss.platform.questionbank.secure-datasource.connect-timeout-seconds", "1");
    p.put("kpss.platform.questionbank.baseline-import.enabled", "true");

    ds(p, "kpss.platform.knowledgeengine.datasource", platformJdbc, KE_ROLE);
    ds(p, "kpss.platform.examcatalog.datasource", platformJdbc, EXAM_CATALOG_ROLE);
    ds(p, "kpss.platform.preparation.datasource", platformJdbc, PREPARATION_ROLE);
    ds(p, "kpss.platform.curriculum.datasource", platformJdbc, CURRICULUM_ROLE);
    ds(p, "kpss.platform.account.datasource", platformJdbc, ACCOUNT_ROLE);
    return p;
  }

  private static void ds(Map<String, String> p, String prefix, String url, String role) {
    p.put(prefix + ".jdbc-url", url);
    p.put(prefix + ".username", role);
    p.put(prefix + ".password", ROLE_PW);
    if (!prefix.contains("backbone-reader-datasource")) {
      p.put(prefix + ".max-pool-size", "2");
    }
  }

  private static ConfigurableApplicationContext startApp(Map<String, String> properties) {
    List<String> args = new ArrayList<>();
    properties.forEach((k, v) -> args.add("--" + k + "=" + v));
    return new SpringApplicationBuilder(PlatformApplication.class, TestBeans.class).run(args.toArray(String[]::new));
  }

  public static class TestBeans {
    private static final JwksTestFixture JWKS = new JwksTestFixture();

    @Bean
    @Primary
    JWKSource<SecurityContext> testJwkSource() {
      return JWKS.jwkSource();
    }

    @Bean
    InMemoryMetricReader inMemoryMetricReader() {
      return InMemoryMetricReader.create();
    }
  }

  private static void createRoles() throws Exception {
    try (Connection c = DriverManager.getConnection(urlOf("postgres"), db.getUsername(), db.getPassword());
        Statement s = c.createStatement()) {
      for (String role :
          List.of(
              ASSESSMENT_ROLE,
              ASSESSMENT_GRADER_ROLE,
              ASSESSMENT_BACKFILL_ROLE,
              QB_ROLE,
              QB_SECURE_ROLE,
              KE_ROLE,
              EXAM_CATALOG_ROLE,
              PREPARATION_ROLE,
              CURRICULUM_ROLE,
              ACCOUNT_ROLE,
              BB_READER_ROLE)) {
        s.execute("DROP ROLE IF EXISTS " + role);
        s.execute("CREATE ROLE " + role + " LOGIN PASSWORD '" + ROLE_PW + "'");
      }
    }
  }

  private static List<OutboxEnvelope> loadQbOutbox(String platformJdbc, int limit) throws Exception {
    List<OutboxEnvelope> out = new ArrayList<>();
    try (Connection c = DriverManager.getConnection(platformJdbc, db.getUsername(), db.getPassword());
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT envelope::text FROM question_bank.platform_outbox WHERE event_type = ? ORDER BY created_at, event_id LIMIT ?")) {
      ps.setString(1, "question_bank.question_version.published");
      ps.setInt(2, limit);
      try (ResultSet rs = ps.executeQuery()) {
        while (rs.next()) {
          out.add(NeutralEnvelopes.fromNeutral(JSON.readValue(rs.getString(1), EnrichedEventEnvelope.class)));
        }
      }
    }
    return out;
  }

  private static List<UUID> queryUuidList(String url, String sql, Object... params) throws Exception {
    List<UUID> out = new ArrayList<>();
    try (Connection c = DriverManager.getConnection(url, db.getUsername(), db.getPassword());
        PreparedStatement ps = c.prepareStatement(sql)) {
      for (int i = 0; i < params.length; i++) {
        ps.setObject(i + 1, params[i]);
      }
      try (ResultSet rs = ps.executeQuery()) {
        while (rs.next()) {
          out.add(UUID.fromString(rs.getString(1)));
        }
      }
    }
    return out;
  }

  private static String urlOf(String database) {
    String base = db.getJdbcUrl();
    int q = base.indexOf('?');
    String query = q >= 0 ? base.substring(q) : "";
    return base.substring(0, base.lastIndexOf('/') + 1) + database + query;
  }

  private static HikariDataSource adminPool(String url) {
    HikariConfig config = new HikariConfig();
    config.setJdbcUrl(url);
    config.setUsername(db.getUsername());
    config.setPassword(db.getPassword());
    config.setMaximumPoolSize(2);
    config.setConnectionTimeout(5_000);
    return new HikariDataSource(config);
  }

  private static void exec(String url, String sql, Object... params) throws Exception {
    try (Connection c = DriverManager.getConnection(url, db.getUsername(), db.getPassword());
        PreparedStatement ps = c.prepareStatement(sql)) {
      for (int i = 0; i < params.length; i++) {
        ps.setObject(i + 1, params[i]);
      }
      ps.execute();
    }
  }

  private static long count(String url, String sql, Object... params) throws Exception {
    try (Connection c = DriverManager.getConnection(url, db.getUsername(), db.getPassword());
        PreparedStatement ps = c.prepareStatement(sql)) {
      for (int i = 0; i < params.length; i++) {
        ps.setObject(i + 1, params[i]);
      }
      try (ResultSet rs = ps.executeQuery()) {
        rs.next();
        return rs.getLong(1);
      }
    }
  }
}
