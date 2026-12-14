package dev.kpssos.platform.app.it.support;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.AccountStandingRepository;
import dev.kpssos.platform.account.PostgresAccountStandingRepository;
import dev.kpssos.platform.account.deletion.PostgresAccountDeletionRequestStore;
import dev.kpssos.platform.account.deletion.RequestAccountDeletionService;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.assessment.AssessmentCompositionConfiguration;
import dev.kpssos.platform.app.assessment.backfill.AssessmentBackfillRunner;
import dev.kpssos.platform.app.assessment.snapshot.AssessmentPinningConfiguration;
import dev.kpssos.platform.app.questionbank.QuestionBankBaselineImportRunner;
import dev.kpssos.platform.assessment.AssessmentSchema;
import dev.kpssos.platform.assessment.backfill.BackfillSummary;
import dev.kpssos.platform.curriculum.CanonicalJsonCurriculumSource;
import dev.kpssos.platform.curriculum.CurriculumPublicationService;
import dev.kpssos.platform.curriculum.PostgresCurriculumRegistryRepository;
import dev.kpssos.platform.examcatalog.CanonicalKpssExamSource;
import dev.kpssos.platform.examcatalog.ExamCatalogPublicationService;
import dev.kpssos.platform.examcatalog.PostgresExamCatalogRepository;
import dev.kpssos.platform.examcatalog.scoring.BundledScoringPolicySource;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyRegistration;
import dev.kpssos.platform.examcatalog.scoring.PostgresExamScoringPolicyRepository;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.CrossRuntimeNode;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import dev.kpssos.platform.preparation.BaselineMigrationService;
import dev.kpssos.platform.preparation.BaselineTarget;
import dev.kpssos.platform.preparation.ConfirmedLearner;
import dev.kpssos.platform.preparation.LegacyLearnerStateDataset;
import dev.kpssos.platform.preparation.PostgresPreparationRepository;
import dev.kpssos.platform.questionbank.baseline.BaselineImportResult;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.io.BufferedReader;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * W9-X — the SPRING half of the cross-runtime Assessment E2E proof ({@code src/test/w9-assessment-e2e.test.ts},
 * WAVE9_EXECUTION_BRIEF §4 "W9-X"). A TEST-ONLY long-running child process launched by Node with {@code platform-app}'s
 * recorded test classpath ({@code target/w9r/classpath.txt}); the {@code CrossRuntimeNode} stdio protocol mirrored:
 * ONE {@code XRT-READY <json>} line, then one JSON command per stdin line answered by ONE {@code XRT-RESULT <json>}
 * line. All JVM output goes to stderr.
 *
 * <p>Commands:
 * <ul>
 *   <li>{@code provision {eligible, ineligible}} — starts PG17, creates context roles before Flyway V001..V022+,
 *       publishes Curriculum v1 + ExamCatalog v1 + KPSS v1 ScoringPolicy, seeds active {@link AccountStanding} and
 *       migrated baseline {@code Preparation} via {@link BaselineMigrationService} (never direct SQL INSERT) for every
 *       eligible learner, and {@code pending_deletion} standing via {@link RequestAccountDeletionService} (no
 *       Preparation) for every ineligible learner; also creates the separate backbone database with narrow SELECT-only
 *       {@value #BB_READER_ROLE};
 *   <li>{@code startApp {baselineUrl?, runKey?, pageSize?, qbImport?, relay?, pinning?, attemptRoutes?, resultsRoute?, http?}}
 *       — boots the REAL {@link PlatformApplication} with the requested W9 slices wired;
 *   <li>{@code stopApp} — closes the running {@link PlatformApplication};
 *   <li>{@code waitForPinning {expectedCount, timeoutMs?}} — waits until W6-R relay and W9-S pinning finish pinning all
 *       {@code expectedCount} versions (0 {@code pin_incident}s);
 *   <li>{@code lookupLegacyVersions {legacyItemIds}} — maps {@code question_bank.legacy_item_map} {@code legacy_item_id ->
 *       question_version_id} for the E2E fixture harness;
 *   <li>{@code inspectOutboxAndIsolation {attemptIds}} — returns {@code assessment.platform_outbox} rows (envelope + byte
 *       size) for those attempts AND checks live Question Bank schema privilege isolation across all active Assessment
 *       pools;
 *   <li>{@code token {userId}} — mints a valid delegated JWT via {@link JwksTestFixture};
 *   <li>{@code shutdown}.
 * </ul>
 */
public final class AssessmentE2EDriver {

  static final String PLATFORM_DB = "w9x_platform";
  static final String BACKBONE_DB = "w9x_platform_backbone";

  static final String ASSESSMENT_ROLE = AssessmentSchema.RUNTIME_ROLE;
  static final String ASSESSMENT_GRADER_ROLE = AssessmentSchema.GRADER_ROLE;
  static final String ASSESSMENT_BACKFILL_ROLE = AssessmentSchema.BACKFILL_ROLE;
  static final String QB_ROLE = "kpss_question_bank_app";
  static final String QB_SECURE_ROLE = "kpss_question_bank_secure";
  static final String KE_ROLE = "kpss_knowledge_engine_app";
  static final String EXAM_CATALOG_ROLE = "kpss_exam_catalog_app";
  static final String PREPARATION_ROLE = "kpss_preparation_app";
  static final String CURRICULUM_ROLE = "kpss_curriculum_registry_app";
  static final String ACCOUNT_ROLE = "kpss_account_lifecycle_app";
  static final String BB_READER_ROLE = "kpss_w9x_backbone_reader";

  // Synthetic test credentials only — never real secrets.
  static final String ROLE_PW = "syn_w9x_role_pw";
  static final String BB_READER_PW = "syn_w9x_bb_reader_pw";
  static final String CORE_CREDENTIAL = "synthetic-w9x-core-to-platform-credential";
  static final String BASELINE_CREDENTIAL = "synthetic-w9x-baseline-credential";

  private static final Pattern UUID_RE =
      Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");
  private static final ObjectMapper JSON = new ObjectMapper();

  private final PostgreSQLContainer<?> db =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("postgres")
          .withUsername("w9x_admin")
          .withPassword("w9x_admin_pw");
  private final int httpPort;
  private String platformJdbc;
  private String backboneJdbc;
  private ConfigurableApplicationContext app;

  private AssessmentE2EDriver() throws Exception {
    this.db.start();
    try (ServerSocket probe = new ServerSocket(0, 0, InetAddress.getLoopbackAddress())) {
      this.httpPort = probe.getLocalPort();
    }
  }

  public static void main(String[] args) throws Exception {
    PrintStream protocol = new PrintStream(new FileOutputStream(FileDescriptor.out), true, StandardCharsets.UTF_8);
    System.setOut(System.err);
    AssessmentE2EDriver driver = new AssessmentE2EDriver();
    try {
      protocol.println("XRT-READY " + JSON.writeValueAsString(driver.ready()));
      BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
      for (String line = in.readLine(); line != null; line = in.readLine()) {
        if (line.isBlank()) {
          continue;
        }
        JsonNode command = JSON.readTree(line);
        ObjectNode result;
        try {
          result = driver.handle(command);
          result.put("ok", true);
        } catch (RuntimeException | Error failure) {
          failure.printStackTrace(System.err);
          result = JSON.createObjectNode();
          result.put("ok", false);
          result.put("error", describe(failure));
        }
        protocol.println("XRT-RESULT " + JSON.writeValueAsString(result));
        if ("shutdown".equals(command.path("cmd").asText())) {
          break;
        }
      }
    } finally {
      driver.close();
    }
    System.exit(0);
  }

  private static String describe(Throwable failure) {
    StringBuilder b = new StringBuilder();
    for (Throwable t = failure; t != null && b.length() < 4000; t = t.getCause()) {
      if (b.length() > 0) b.append(" <- ");
      b.append(t.getClass().getSimpleName()).append(": ").append(t.getMessage());
      if (t.getCause() == t) break;
    }
    return b.toString();
  }

  private ObjectNode ready() {
    ObjectNode r = JSON.createObjectNode();
    r.put("adminUrl", CrossRuntimeNode.postgresUrl(urlOf("postgres"), db.getUsername(), db.getPassword()));
    r.put("springBaseUrl", "http://127.0.0.1:" + httpPort);
    r.put("coreCredential", CORE_CREDENTIAL);
    r.put("baselineCredential", BASELINE_CREDENTIAL);
    r.put("assessmentRole", ASSESSMENT_ROLE);
    r.put("graderRole", ASSESSMENT_GRADER_ROLE);
    r.put("backfillRole", ASSESSMENT_BACKFILL_ROLE);
    r.put("rolePassword", ROLE_PW);
    r.put("backboneReaderRole", BB_READER_ROLE);
    r.put("backboneReaderPassword", BB_READER_PW);
    return r;
  }

  private ObjectNode handle(JsonNode c) throws Exception {
    String cmd = c.path("cmd").asText();
    return switch (cmd) {
      case "provision" -> provision(c);
      case "startApp" -> startApp(c);
      case "stopApp" -> stopApp();
      case "waitForPinning" -> waitForPinning(c);
      case "lookupLegacyVersions" -> lookupLegacyVersions(c);
      case "inspectOutboxAndIsolation" -> inspectOutboxAndIsolation(c);
      case "token" -> {
        ObjectNode r = JSON.createObjectNode();
        r.put("token", TestBeans.JWKS.validToken(UUID.fromString(uuid(c.path("userId").asText()))));
        yield r;
      }
      case "shutdown" -> JSON.createObjectNode();
      default -> throw new IllegalArgumentException("unknown command " + cmd);
    };
  }

  // ------------------------------------------------------------------------------------------------ provision

  private ObjectNode provision(JsonNode c) throws Exception {
    if (platformJdbc != null) {
      throw new IllegalStateException("already provisioned");
    }
    List<UUID> eligible = uuidList(c.path("eligible"), "eligible");
    List<UUID> ineligible = uuidList(c.path("ineligible"), "ineligible");

    createRoles();
    exec(urlOf("postgres"), "CREATE DATABASE " + PLATFORM_DB);
    exec(urlOf("postgres"), "CREATE DATABASE " + BACKBONE_DB);
    platformJdbc = urlOf(PLATFORM_DB);
    backboneJdbc = urlOf(BACKBONE_DB);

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

    publishCatalogAndSeedLearners(eligible, ineligible);

    ObjectNode out = JSON.createObjectNode();
    out.put("platformJdbcUrl", stripQuery(platformJdbc));
    out.put("platformPostgresUrl", CrossRuntimeNode.postgresUrl(platformJdbc, db.getUsername(), db.getPassword()));
    out.put("backboneJdbcUrl", stripQuery(backboneJdbc));
    out.put("backbonePostgresUrl", CrossRuntimeNode.postgresUrl(backboneJdbc, db.getUsername(), db.getPassword()));
    return out;
  }

  private void publishCatalogAndSeedLearners(List<UUID> eligible, List<UUID> ineligible) throws Exception {
    try (ContextBoundDataSource curriculumDs =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec(
                "curriculum-registry", platformJdbc, "curriculum_registry", CURRICULUM_ROLE, ROLE_PW, 2))) {
      new CurriculumPublicationService(
              new PostgresCurriculumRegistryRepository(curriculumDs.dataSource(), new OutboxStore(curriculumDs.jdbc(), JSON)),
              new CanonicalJsonCurriculumSource(JSON))
          .importFromLegacySource("w9x-seed");
    }
    try (ContextBoundDataSource examCatalogDs =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec(
                "exam-catalog", platformJdbc, "exam_catalog", EXAM_CATALOG_ROLE, ROLE_PW, 2))) {
      var repo = new PostgresExamCatalogRepository(examCatalogDs.dataSource(), new OutboxStore(examCatalogDs.jdbc(), JSON));
      new ExamCatalogPublicationService(repo, new CanonicalKpssExamSource(JSON)).importFromExamSource("w9x-seed");
      new ExamScoringPolicyRegistration(repo, new PostgresExamScoringPolicyRepository(examCatalogDs.dataSource()))
          .register(BundledScoringPolicySource.kpssV1(JSON).load());
    }
    try (ContextBoundDataSource accountDs =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec(
                "account-lifecycle", platformJdbc, "account_lifecycle", ACCOUNT_ROLE, ROLE_PW, 2))) {
      AccountStandingRepository standings = new PostgresAccountStandingRepository(accountDs.dataSource());
      for (UUID user : eligible) {
        standings.bootstrapActive(user, "w9x-seed");
      }
      RequestAccountDeletionService deletionService =
          new RequestAccountDeletionService(standings, new PostgresAccountDeletionRequestStore(accountDs.dataSource()));
      for (UUID user : ineligible) {
        standings.bootstrapActive(user, "w9x-seed");
        deletionService.request(new UserPrincipal(user, null, null), user);
      }
    }
    List<UUID> sortedEligible = new ArrayList<>(eligible);
    sortedEligible.sort(Comparator.comparing(UUID::toString));
    try (ContextBoundDataSource prepDs =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec("preparation", platformJdbc, "preparation", PREPARATION_ROLE, ROLE_PW, 2))) {
      var repo = new PostgresPreparationRepository(prepDs.dataSource(), new OutboxStore(prepDs.jdbc(), JSON));
      new BaselineMigrationService(repo, BaselineTarget.KPSS_V1, Clock.systemUTC())
          .run(
              (after, limit) -> {
                List<ConfirmedLearner> page = new ArrayList<>();
                for (UUID u : sortedEligible) {
                  if (after == null || u.toString().compareTo(after.toString()) > 0) {
                    page.add(new ConfirmedLearner(u, Set.of(LegacyLearnerStateDataset.EXAMS)));
                    if (page.size() >= limit) break;
                  }
                }
                return page;
              },
              500);
    }
  }

  // ------------------------------------------------------------------------------------------------ startApp / stopApp

  private ObjectNode startApp(JsonNode c) {
    if (platformJdbc == null) throw new IllegalStateException("not provisioned");
    if (app != null) throw new IllegalStateException("platform application is already running");

    String runKey = c.hasNonNull("runKey") ? c.get("runKey").asText() : null;
    String baselineUrl = c.hasNonNull("baselineUrl") ? c.get("baselineUrl").asText() : null;
    if (runKey != null && baselineUrl == null) {
      throw new IllegalArgumentException("a backfill run needs baselineUrl");
    }
    int pageSize = Math.max(1, c.path("pageSize").asInt(2));
    boolean qbImport = c.path("qbImport").asBoolean(false);
    boolean relay = c.path("relay").asBoolean(false);
    boolean pinning = c.path("pinning").asBoolean(false);
    boolean attemptRoutes = c.path("attemptRoutes").asBoolean(false);
    boolean resultsRoute = c.path("resultsRoute").asBoolean(false);
    boolean http = c.path("http").asBoolean(false);

    Map<String, String> p = new LinkedHashMap<>();
    p.put("server.port", http ? String.valueOf(httpPort) : "0");
    p.put("server.address", "127.0.0.1");
    p.put("spring.datasource.url", platformJdbc);
    p.put("spring.datasource.username", db.getUsername());
    p.put("spring.datasource.password", db.getPassword());
    p.put("spring.datasource.hikari.maximum-pool-size", "2");
    p.put("spring.datasource.hikari.minimum-idle", "0");

    p.put("kpss.platform.environment", "test");
    p.put("kpss.platform.auth.jwks-uri", "https://kpss-os.test/jwks.json");
    p.put("kpss.platform.auth.issuer", JwksTestFixture.ISSUER);
    p.put("kpss.platform.auth.audience", JwksTestFixture.AUDIENCE);
    p.put("kpss.platform.workload.caller-registry-json", "{\"core\":\"" + CORE_CREDENTIAL + "\"}");

    ds(p, "kpss.platform.assessment.datasource", platformJdbc, ASSESSMENT_ROLE);
    ds(p, "kpss.platform.assessment.grading-datasource", platformJdbc, ASSESSMENT_GRADER_ROLE);
    ds(p, "kpss.platform.assessment.backfill-datasource", platformJdbc, ASSESSMENT_BACKFILL_ROLE);
    ds(p, "kpss.platform.account.datasource", platformJdbc, ACCOUNT_ROLE);
    ds(p, "kpss.platform.curriculum.datasource", platformJdbc, CURRICULUM_ROLE);
    ds(p, "kpss.platform.preparation.datasource", platformJdbc, PREPARATION_ROLE);
    ds(p, "kpss.platform.examcatalog.datasource", platformJdbc, EXAM_CATALOG_ROLE);
    ds(p, "kpss.platform.questionbank.datasource", platformJdbc, QB_ROLE);
    ds(p, "kpss.platform.questionbank.secure-datasource", platformJdbc, QB_SECURE_ROLE);
    ds(p, "kpss.platform.knowledgeengine.datasource", platformJdbc, KE_ROLE);

    if (runKey != null) {
      p.put("kpss.platform.assessment.backfill.enabled", "true");
      p.put("kpss.platform.assessment.backfill.run-key", runKey);
      p.put("kpss.platform.assessment.baseline-client.base-url", baselineUrl);
      p.put("kpss.platform.assessment.baseline-client.page-size", String.valueOf(pageSize));
      p.put("kpss.platform.assessment.baseline-client.credential", BASELINE_CREDENTIAL);
    }
    if (qbImport) {
      p.put("kpss.platform.questionbank.baseline-import.enabled", "true");
    }
    if (relay) {
      p.put("kpss.platform.backbone.jdbc-url", backboneJdbc);
      p.put("kpss.platform.backbone.username", db.getUsername());
      p.put("kpss.platform.backbone.password", db.getPassword());
      p.put("kpss.platform.publication.relay.enabled", "true");
    }
    if (pinning) {
      p.put("kpss.platform.assessment.pinning.enabled", "true");
      p.put("kpss.platform.assessment.pinning.backbone-reader-datasource.jdbc-url", backboneJdbc);
      p.put("kpss.platform.assessment.pinning.backbone-reader-datasource.username", BB_READER_ROLE);
      p.put("kpss.platform.assessment.pinning.backbone-reader-datasource.password", BB_READER_PW);
    }
    if (attemptRoutes) {
      p.put("kpss.platform.assessment.attempt-routes.enabled", "true");
    }
    if (resultsRoute) {
      p.put("kpss.platform.assessment.results-route.enabled", "true");
    }

    List<String> args = new ArrayList<>();
    p.forEach((k, v) -> args.add("--" + k + "=" + v));
    app = new SpringApplicationBuilder(PlatformApplication.class, TestBeans.class).run(args.toArray(String[]::new));

    ObjectNode r = JSON.createObjectNode();
    r.put("http", http);
    if (runKey != null) {
      BackfillSummary s = app.getBean(AssessmentBackfillRunner.class).lastSummary();
      if (s != null) {
        ObjectNode summary = r.putObject("backfillSummary");
        summary.put("pages", s.pages());
        summary.put("usersSeen", s.usersSeen());
        summary.put("imported", s.imported());
        summary.put("unchanged", s.unchanged());
        summary.put("skippedIneligible", s.skippedIneligible());
        summary.put("skippedNotEstablished", s.skippedNotEstablished());
        summary.put("resultsWritten", s.resultsWritten());
        summary.put("resultsDeleted", s.resultsDeleted());
      }
    }
    if (qbImport) {
      BaselineImportResult qbResult = app.getBean(QuestionBankBaselineImportRunner.class).lastResult();
      if (qbResult != null) {
        ObjectNode qb = r.putObject("qbImportResult");
        qb.put("revision", qbResult.revision());
        qb.put("alreadyImported", qbResult.alreadyImported());
        qb.put("versionsInserted", qbResult.versionsInserted());
      }
    }
    return r;
  }

  private ObjectNode stopApp() {
    ConfigurableApplicationContext current = app;
    app = null;
    if (current != null) {
      current.close();
    }
    ObjectNode r = JSON.createObjectNode();
    r.put("stopped", current != null);
    return r;
  }

  // ------------------------------------------------------------------------------------------------ pinning & queries

  private ObjectNode waitForPinning(JsonNode c) throws Exception {
    if (platformJdbc == null || backboneJdbc == null) throw new IllegalStateException("not provisioned");
    int expected = Math.max(1, c.path("expectedCount").asInt(487));
    long timeoutMs = Math.max(1_000L, c.path("timeoutMs").asLong(90_000L));
    long deadline = System.nanoTime() + timeoutMs * 1_000_000L;

    long qbTotal;
    long qbOutboxTotal;
    long qbOutboxPending;
    long backboneCount;
    long pinnedCount;
    long gradingKeyCount;
    long pinIncidents;

    while (true) {
      qbTotal = count(platformJdbc, "SELECT count(*) FROM question_bank.question_version");
      qbOutboxTotal = count(platformJdbc, "SELECT count(*) FROM question_bank.platform_outbox");
      qbOutboxPending = count(platformJdbc, "SELECT count(*) FROM question_bank.platform_outbox WHERE processed_at IS NULL");
      backboneCount = count(backboneJdbc, "SELECT count(*) FROM platform_event_backbone");
      pinnedCount = count(platformJdbc, "SELECT count(*) FROM assessment.pinned_question");
      gradingKeyCount = count(platformJdbc, "SELECT count(*) FROM assessment.grading_key");
      pinIncidents = count(platformJdbc, "SELECT count(*) FROM assessment.pin_incident");

      if (pinIncidents > 0) {
        throw new IllegalStateException("pin_incident count > 0 during pinning: " + pinIncidents);
      }
      if (qbOutboxPending == 0 && backboneCount >= expected && pinnedCount >= expected && gradingKeyCount >= expected) {
        break;
      }
      if (System.nanoTime() >= deadline) {
        throw new IllegalStateException(
            "Timed out waiting for W6-R relay + W9-S pinning: expected="
                + expected
                + " qbTotal="
                + qbTotal
                + " qbOutboxPending="
                + qbOutboxPending
                + " backboneCount="
                + backboneCount
                + " pinnedCount="
                + pinnedCount
                + " gradingKeyCount="
                + gradingKeyCount);
      }
      Thread.sleep(100);
    }

    ObjectNode r = JSON.createObjectNode();
    r.put("expectedCount", expected);
    r.put("qbTotal", qbTotal);
    r.put("qbOutboxTotal", qbOutboxTotal);
    r.put("qbOutboxPending", qbOutboxPending);
    r.put("backboneCount", backboneCount);
    r.put("pinnedCount", pinnedCount);
    r.put("gradingKeyCount", gradingKeyCount);
    r.put("pinIncidents", pinIncidents);
    return r;
  }

  private ObjectNode lookupLegacyVersions(JsonNode c) throws Exception {
    if (platformJdbc == null) throw new IllegalStateException("not provisioned");
    ObjectNode byLegacyId = JSON.createObjectNode();
    List<String> requested = new ArrayList<>();
    for (JsonNode n : c.path("legacyItemIds")) {
      requested.add(n.asText());
    }
    try (Connection conn = DriverManager.getConnection(platformJdbc, db.getUsername(), db.getPassword());
        PreparedStatement ps =
            conn.prepareStatement(
                "SELECT legacy_item_id, question_version_id::text FROM question_bank.legacy_item_map WHERE question_version_id IS NOT NULL")) {
      try (ResultSet rs = ps.executeQuery()) {
        while (rs.next()) {
          String legacyId = rs.getString(1);
          if (requested.isEmpty() || requested.contains(legacyId)) {
            byLegacyId.put(legacyId, rs.getString(2));
          }
        }
      }
    }
    ObjectNode r = JSON.createObjectNode();
    r.set("byLegacyId", byLegacyId);
    return r;
  }

  private ObjectNode inspectOutboxAndIsolation(JsonNode c) throws Exception {
    if (platformJdbc == null) throw new IllegalStateException("not provisioned");
    List<String> attemptIds = new ArrayList<>();
    for (JsonNode n : c.path("attemptIds")) {
      attemptIds.add(uuid(n.asText()));
    }

    ArrayNode events = JSON.createArrayNode();
    if (!attemptIds.isEmpty()) {
      try (Connection conn = DriverManager.getConnection(platformJdbc, db.getUsername(), db.getPassword());
          PreparedStatement ps =
              conn.prepareStatement(
                  "SELECT event_id::text, event_type, contract_version, aggregate_type, aggregate_id,"
                      + " envelope::text, pg_column_size(envelope) AS payload_bytes"
                      + " FROM assessment.platform_outbox WHERE aggregate_id = ANY(?::text[]) ORDER BY created_at, event_id")) {
        ps.setArray(1, conn.createArrayOf("text", attemptIds.toArray(String[]::new)));
        try (ResultSet rs = ps.executeQuery()) {
          while (rs.next()) {
            ObjectNode row = events.addObject();
            row.put("eventId", rs.getString("event_id"));
            row.put("eventType", rs.getString("event_type"));
            row.put("contractVersion", rs.getString("contract_version"));
            row.put("aggregateType", rs.getString("aggregate_type"));
            row.put("aggregateId", rs.getString("aggregate_id"));
            row.set("envelope", JSON.readTree(rs.getString("envelope")));
            row.put("envelopeBytes", rs.getLong("payload_bytes"));
          }
        }
      }
    }

    boolean qbIsolationDenied = checkQbIsolation();
    ObjectNode out = JSON.createObjectNode();
    out.set("events", events);
    out.put("qbIsolationDenied", qbIsolationDenied);
    return out;
  }

  private boolean checkQbIsolation() {
    if (app == null) {
      throw new IllegalStateException("application must be running to inspect Assessment pool isolation");
    }
    List<DataSource> pools = new ArrayList<>();
    pools.add(app.getBean(AssessmentPinningConfiguration.ASSESSMENT_RUNTIME_POOL, ContextBoundDataSource.class).dataSource());
    pools.add(app.getBean(AssessmentCompositionConfiguration.GRADER_POOL, ContextBoundDataSource.class).dataSource());
    pools.add(app.getBean("assessmentBackfillDataSource", ContextBoundDataSource.class).dataSource());
    if (app.containsBean(AssessmentPinningConfiguration.READER_POOL)) {
      pools.add(app.getBean(AssessmentPinningConfiguration.READER_POOL, DataSource.class));
    }

    for (DataSource pool : pools) {
      JdbcClient jdbc = JdbcClient.create(pool);
      Boolean qbSchemaExists =
          jdbc.sql("SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'question_bank')")
              .query(Boolean.class)
              .single();
      if (Boolean.TRUE.equals(qbSchemaExists)) {
        Boolean hasUsage =
            jdbc.sql("SELECT has_schema_privilege(current_user, 'question_bank', 'USAGE')").query(Boolean.class).single();
        if (Boolean.TRUE.equals(hasUsage)) {
          return false;
        }
      }
      try {
        jdbc.sql("SELECT count(*) FROM question_bank.question_version").query(Long.class).single();
        return false;
      } catch (DataAccessException expected) {
        // expected permission denied
      }
    }
    return true;
  }

  // ------------------------------------------------------------------------------------------------ helpers

  private void createRoles() throws Exception {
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
              ACCOUNT_ROLE)) {
        s.execute("DROP ROLE IF EXISTS " + role);
        s.execute("CREATE ROLE " + role + " LOGIN PASSWORD '" + ROLE_PW + "'");
      }
      s.execute("DROP ROLE IF EXISTS " + BB_READER_ROLE);
      s.execute("CREATE ROLE " + BB_READER_ROLE + " LOGIN PASSWORD '" + BB_READER_PW + "'");
    }
  }

  private static void ds(Map<String, String> p, String prefix, String url, String role) {
    p.put(prefix + ".jdbc-url", url);
    p.put(prefix + ".username", role);
    p.put(prefix + ".password", ROLE_PW);
    p.put(prefix + ".max-pool-size", "2");
  }

  private String urlOf(String database) {
    String base = db.getJdbcUrl();
    int q = base.indexOf('?');
    String query = q >= 0 ? base.substring(q) : "";
    return base.substring(0, base.lastIndexOf('/') + 1) + database + query;
  }

  private static String stripQuery(String jdbcUrl) {
    int q = jdbcUrl.indexOf('?');
    return q < 0 ? jdbcUrl : jdbcUrl.substring(0, q);
  }

  private HikariDataSource adminPool(String url) {
    HikariConfig config = new HikariConfig();
    config.setJdbcUrl(url);
    config.setUsername(db.getUsername());
    config.setPassword(db.getPassword());
    config.setMaximumPoolSize(2);
    config.setConnectionTimeout(5_000);
    return new HikariDataSource(config);
  }

  private void exec(String url, String sql, Object... params) throws Exception {
    try (Connection c = DriverManager.getConnection(url, db.getUsername(), db.getPassword());
        PreparedStatement ps = c.prepareStatement(sql)) {
      for (int i = 0; i < params.length; i++) {
        ps.setObject(i + 1, params[i]);
      }
      ps.execute();
    }
  }

  private long count(String url, String sql, Object... params) throws Exception {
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

  private static String uuid(String value) {
    if (!UUID_RE.matcher(value).matches()) {
      throw new IllegalArgumentException("not a lower-case uuid: " + value);
    }
    return value;
  }

  private static List<UUID> uuidList(JsonNode array, String field) {
    List<UUID> out = new ArrayList<>();
    for (JsonNode n : array) {
      out.add(UUID.fromString(uuid(n.asText())));
    }
    if (out.isEmpty()) {
      throw new IllegalArgumentException(field + " must not be empty");
    }
    return out;
  }

  private void close() {
    try {
      stopApp();
    } catch (RuntimeException ignored) {
      // best effort
    }
    db.stop();
  }

  public static class TestBeans {
    static final JwksTestFixture JWKS = new JwksTestFixture();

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
}
