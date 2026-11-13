package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.KeConceptUsabilityFailureCode;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogQuery;
import dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogs;
import dev.kpssos.platform.app.knowledgeengine.KnowledgeEngineBackfillRunner;
import dev.kpssos.platform.app.questionbank.QuestionBankBaselineImportRunner;
import dev.kpssos.platform.curriculum.ConceptUsability;
import dev.kpssos.platform.curriculum.conceptcatalog.SpringKeShadowConceptCatalog;
import dev.kpssos.platform.curriculum.conceptcatalog.SpringKeShadowConceptCatalog.CatalogNotReadyException;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineBackfillPrivilegeGuard;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService.Outcome;
import dev.kpssos.platform.questionbank.application.QuestionVersionPublishedEvents;
import dev.kpssos.platform.questionbank.baseline.BaselineImportResult;
import dev.kpssos.platform.questionbank.baseline.BaselineQuestionImporter;
import dev.kpssos.platform.questionbank.baseline.JsonStudyContentPoolSource;
import dev.kpssos.platform.questionbank.baseline.LegacyItemDisposition;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * W5-W2 exit evidence (WAVE5_EXECUTION_BRIEF §7 W5-8): the full application with the OPERATOR switches on, against real
 * PostgreSQL 17 — Knowledge Engine + its backfill, Question Bank + its baseline import, and Curriculum Registry.
 *
 * <ul>
 *   <li>(b) the backfill runner verified the import-only identity against its exact V016 boundary before it imported
 *       (the backfill completed, so the guard passed), and the guard bean binds the import-only pool;
 *   <li>(a) the baseline import ran ONCE at startup through the Question Bank runtime pool and imported the checked-in
 *       487-question pool (116/157/105/109/0 + 142 non-pool map rows, one outbox event per version); a second run —
 *       through the runner and through the importer — writes nothing;
 *   <li>(d) Curriculum's {@link SpringKeShadowConceptCatalog} is answered by the Knowledge Engine query through the
 *       composition-root binding, and {@code SHADOW_NOT_READY} surfaces as the catalog's not-ready failure.
 * </ul>
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(Wave5OperatorEntryPointsAppIT.ItBeans.class)
class Wave5OperatorEntryPointsAppIT {

  private static final String KE_ROLE = "kpss_knowledge_engine_app";
  private static final String KE_BACKFILL_ROLE = "kpss_knowledge_engine_backfill";
  private static final String QB_ROLE = "kpss_question_bank_app";
  private static final String CURRICULUM_ROLE = "kpss_curriculum_registry_app";
  // synthetic — never real secrets
  private static final String KE_PW = "syn_w5w2_ke_pw";
  private static final String KE_BACKFILL_PW = "syn_w5w2_ke_bf_pw";
  private static final String QB_PW = "syn_w5w2_qb_pw";
  private static final String CURRICULUM_PW = "syn_w5w2_cur_pw";
  private static final String RUN_KEY = "w5w2-operator-it";
  private static final int POOL_QUESTIONS = 487;
  private static final int NON_POOL_CHALLENGES = 142;

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_w5w2")
          .withUsername("w5w2_admin")
          .withPassword("w5w2_admin_pw");

  private static final Path SNAPSHOT;

  static {
    DB.start();
    // every context role exists BEFORE the migrations run, so their grant blocks provision them
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      String[][] roles = {{KE_ROLE, KE_PW}, {KE_BACKFILL_ROLE, KE_BACKFILL_PW}, {QB_ROLE, QB_PW}, {CURRICULUM_ROLE, CURRICULUM_PW}};
      for (String[] r : roles) {
        s.execute("DROP ROLE IF EXISTS " + r[0]);
        s.execute("CREATE ROLE " + r[0] + " LOGIN PASSWORD '" + r[1] + "'");
      }
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the context roles", e);
    }
    SNAPSHOT = KnowledgeEngineSnapshotPages.writeFixture();
  }

  @Autowired ApplicationContext context;

  @DynamicPropertySource
  static void props(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", DB::getJdbcUrl);
    registry.add("spring.datasource.username", DB::getUsername);
    registry.add("spring.datasource.password", DB::getPassword);
    registry.add("kpss.platform.knowledgeengine.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.knowledgeengine.datasource.username", () -> KE_ROLE);
    registry.add("kpss.platform.knowledgeengine.datasource.password", () -> KE_PW);
    registry.add("kpss.platform.knowledgeengine.backfill.enabled", () -> "true");
    registry.add("kpss.platform.knowledgeengine.backfill.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.knowledgeengine.backfill.datasource.username", () -> KE_BACKFILL_ROLE);
    registry.add("kpss.platform.knowledgeengine.backfill.datasource.password", () -> KE_BACKFILL_PW);
    registry.add("kpss.platform.knowledgeengine.backfill.snapshot-directory", SNAPSHOT::toString);
    registry.add("kpss.platform.knowledgeengine.backfill.run-key", () -> RUN_KEY);
    registry.add("kpss.platform.questionbank.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.questionbank.datasource.username", () -> QB_ROLE);
    registry.add("kpss.platform.questionbank.datasource.password", () -> QB_PW);
    registry.add("kpss.platform.questionbank.baseline-import.enabled", () -> "true");
    registry.add("kpss.platform.curriculum.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.curriculum.datasource.username", () -> CURRICULUM_ROLE);
    registry.add("kpss.platform.curriculum.datasource.password", () -> CURRICULUM_PW);
    registry.add("kpss.platform.auth.jwks-uri", () -> "https://kpss-os.test/jwks.json");
    registry.add("kpss.platform.auth.issuer", () -> "https://kpss-os.test/auth/v1");
  }

  @AfterAll
  static void stop() {
    DB.stop();
  }

  private static Connection admin() throws Exception {
    return DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
  }

  private static long count(String sql) throws Exception {
    try (Connection c = admin();
        Statement s = c.createStatement();
        ResultSet rs = s.executeQuery(sql)) {
      rs.next();
      return rs.getLong(1);
    }
  }

  // ---- (b) the backfill-role privilege guard ------------------------------------------------------------------

  @Test
  void theBackfillGuardIsWiredOnTheImportOnlyPoolAndTheBackfillRanBehindIt() {
    KnowledgeEngineBackfillPrivilegeGuard guard = context.getBean(KnowledgeEngineBackfillPrivilegeGuard.class);
    assertThat(context.getBeanNamesForType(KnowledgeEngineBackfillPrivilegeGuard.class)).containsExactly("knowledgeEngineBackfillPrivilegeGuard");
    assertThatCode(guard::enforce).as("the migrated import-only role holds exactly its V016 boundary").doesNotThrowAnyException();
    var result = context.getBean(KnowledgeEngineBackfillRunner.class).lastResult();
    assertThat(result).as("the runner enforced the guard and then imported").isNotNull();
    assertThat(result.outcome()).isEqualTo(Outcome.COMPLETED);
    assertThat(result.watermark()).isEqualTo(KnowledgeEngineSnapshotPages.WATERMARK);
  }

  // ---- (a) the baseline import --------------------------------------------------------------------------------

  @Test
  void theBaselineImportRanOnceAtStartupAndImportedTheWholePool() throws Exception {
    assertThat(context.getBeanNamesForType(BaselineQuestionImporter.class)).containsExactly("questionBankBaselineQuestionImporter");
    QuestionBankBaselineImportRunner runner = context.getBean(QuestionBankBaselineImportRunner.class);
    BaselineImportResult startup = runner.lastResult();
    assertThat(startup).as("the startup run happened").isNotNull();
    String revision = JsonStudyContentPoolSource.current().load().revision();
    assertThat(startup.revision()).isEqualTo(revision);
    assertThat(startup.alreadyImported()).as("the startup run is the first run against this fresh database").isFalse();
    assertThat(startup.versionsInserted()).isEqualTo(POOL_QUESTIONS);
    assertThat(startup.insertedBySubject())
        .containsExactlyInAnyOrderEntriesOf(
            Map.of(QuestionSubject.TURKCE, 116, QuestionSubject.MATEMATIK, 157, QuestionSubject.TARIH, 105, QuestionSubject.COGRAFYA, 109, QuestionSubject.VATANDASLIK, 0));
    assertThat(startup.rows()).hasSize(POOL_QUESTIONS + NON_POOL_CHALLENGES);
    Map<LegacyItemDisposition, Integer> byDisposition = startup.rowsByDisposition();
    assertThat(byDisposition.get(LegacyItemDisposition.QUESTION_VERSION)).isEqualTo(POOL_QUESTIONS);
    assertThat(byDisposition.get(LegacyItemDisposition.NOT_IMPORTED)).isEqualTo(NON_POOL_CHALLENGES);

    assertThat(count("SELECT count(*) FROM question_bank.question_version")).isEqualTo(POOL_QUESTIONS);
    assertThat(count("SELECT count(*) FROM question_bank.question_version WHERE origin = 'MIGRATION_BASELINE' AND publish_sequence = 1"))
        .isEqualTo(POOL_QUESTIONS);
    assertThat(count("SELECT count(*) FROM question_bank.question_version_secret")).isEqualTo(POOL_QUESTIONS);
    assertThat(count("SELECT count(*) FROM question_bank.legacy_item_map")).isEqualTo(POOL_QUESTIONS + NON_POOL_CHALLENGES);
    assertThat(count("SELECT count(*) FROM question_bank.platform_outbox WHERE event_type = '" + QuestionVersionPublishedEvents.EVENT_TYPE + "'"))
        .isEqualTo(POOL_QUESTIONS);
    for (Map.Entry<String, Long> subject : Map.of("turkce", 116L, "matematik", 157L, "tarih", 105L, "cografya", 109L).entrySet()) {
      assertThat(count("SELECT count(*) FROM question_bank.question WHERE subject = '" + subject.getKey() + "'")).as(subject.getKey()).isEqualTo(subject.getValue());
    }
  }

  @Test
  void aSecondRunWritesNothing() throws Exception {
    long versions = count("SELECT count(*) FROM question_bank.question_version");
    long events = count("SELECT count(*) FROM question_bank.platform_outbox");
    long mapRows = count("SELECT count(*) FROM question_bank.legacy_item_map");
    assertThat(versions).isEqualTo(POOL_QUESTIONS);

    // the operator restarts with the switch still on: a second runner over the same importer re-checks the revision's
    // map and writes nothing (a fresh instance, so the startup bean keeps its own first-run result)
    QuestionBankBaselineImportRunner runner =
        new QuestionBankBaselineImportRunner(
            context.getBean(BaselineQuestionImporter.class), JsonStudyContentPoolSource.current(), context.getBean(StructuredLogger.class));
    runner.run(null);
    BaselineImportResult rerun = runner.lastResult();
    assertThat(rerun.alreadyImported()).isTrue();
    assertThat(rerun.versionsInserted()).isZero();
    assertThat(rerun.insertedBySubject().values()).allMatch(n -> n == 0);
    assertThat(rerun.rows()).hasSize(POOL_QUESTIONS + NON_POOL_CHALLENGES);

    // ...and so does the importer bean called directly
    BaselineImportResult direct = context.getBean(BaselineQuestionImporter.class).importFrom(JsonStudyContentPoolSource.current());
    assertThat(direct.alreadyImported()).isTrue();
    assertThat(direct.versionsInserted()).isZero();
    assertThat(direct.insertedBySubject()).containsEntry(QuestionSubject.MATEMATIK, 0);

    assertThat(count("SELECT count(*) FROM question_bank.question_version")).isEqualTo(versions);
    assertThat(count("SELECT count(*) FROM question_bank.platform_outbox")).isEqualTo(events);
    assertThat(count("SELECT count(*) FROM question_bank.legacy_item_map")).isEqualTo(mapRows);
  }

  // ---- (d) Curriculum's concept catalog over the Knowledge Engine query ---------------------------------------

  @Test
  void curriculumsConceptCatalogIsAnsweredByTheKnowledgeEngineQuery() {
    assertThat(context.getBeanNamesForType(KnowledgeEngineConceptCatalogQuery.class)).containsExactly("curriculumKnowledgeEngineConceptCatalogQuery");
    KnowledgeEngineConceptCatalogs catalogs = context.getBean(KnowledgeEngineConceptCatalogs.class);
    SpringKeShadowConceptCatalog catalog = catalogs.newCatalog();
    assertThat(catalog).isNotSameAs(catalogs.newCatalog());
    UUID usable = UUID.fromString(KnowledgeEngineSnapshotPages.USABLE);
    UUID redirected = UUID.fromString(KnowledgeEngineSnapshotPages.REDIRECTED);
    UUID deprecated = UUID.fromString(KnowledgeEngineSnapshotPages.DEPRECATED);
    UUID unknown = UUID.fromString("00000000-0000-4000-8000-0000000c0fff");

    Map<UUID, Optional<ConceptUsability>> verdicts = catalog.prefetch(List.of(usable, redirected, deprecated, unknown));
    assertThat(verdicts.get(usable)).contains(ConceptUsability.USABLE);
    assertThat(verdicts.get(redirected)).contains(ConceptUsability.NOT_USABLE);
    assertThat(verdicts.get(deprecated)).contains(ConceptUsability.NOT_USABLE);
    assertThat(verdicts.get(unknown)).isEmpty();
    assertThat(catalog.lastAppliedSequence()).hasValue(KnowledgeEngineSnapshotPages.WATERMARK);
    assertThat(catalog.catalogLabel()).isEqualTo(SpringKeShadowConceptCatalog.LABEL);
  }

  @Test
  void aBackfillRunInFlightTurnsTheCatalogNotReady() throws Exception {
    try (Connection c = admin(); Statement s = c.createStatement()) {
      s.execute(
          "INSERT INTO knowledge_engine.backfill_checkpoint (run_key, watermark, status, started_at, updated_at)"
              + " VALUES ('w5w2-in-flight', 8, 'in_progress', now(), now())");
    }
    try {
      SpringKeShadowConceptCatalog catalog = context.getBean(KnowledgeEngineConceptCatalogs.class).newCatalog();
      assertThatThrownBy(() -> catalog.usability(UUID.fromString(KnowledgeEngineSnapshotPages.USABLE)))
          .isInstanceOfSatisfying(CatalogNotReadyException.class, e -> assertThat(e.failureCode()).isEqualTo(KeConceptUsabilityFailureCode.SHADOWNOTREADY));
    } finally {
      try (Connection c = admin(); Statement s = c.createStatement()) {
        s.execute("DELETE FROM knowledge_engine.backfill_checkpoint WHERE run_key = 'w5w2-in-flight'");
      }
    }
    assertThat(context.getBean(KnowledgeEngineConceptCatalogs.class).newCatalog().usability(UUID.fromString(KnowledgeEngineSnapshotPages.USABLE)))
        .contains(ConceptUsability.USABLE);
  }

  @TestConfiguration
  static class ItBeans {
    @Bean
    com.nimbusds.jose.jwk.source.JWKSource<com.nimbusds.jose.proc.SecurityContext> testJwkSource() {
      return AbstractAppIT.JWKS.jwkSource();
    }

    @Bean
    InMemoryMetricReader inMemoryMetricReader() {
      return InMemoryMetricReader.create();
    }
  }
}
