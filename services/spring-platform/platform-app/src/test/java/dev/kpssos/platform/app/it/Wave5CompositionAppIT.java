package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.GetExamVersionRequest;
import dev.kpssos.contracts.generated.KeConceptUsability;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import dev.kpssos.contracts.generated.QuestionBankPublishQuestionResponse;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogs;
import dev.kpssos.platform.app.knowledgeengine.KnowledgeEngineBackfillRunner;
import dev.kpssos.platform.app.questionbank.QuestionBankBaselineImportRunner;
import dev.kpssos.platform.app.questionbank.InProcessExamVersionLookup;
import dev.kpssos.platform.app.questionbank.KnowledgeEngineConceptUsabilityPort;
import dev.kpssos.platform.examcatalog.ExamCatalogPublicationService;
import dev.kpssos.platform.examcatalog.ExamVersion;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineBackfillPrivilegeGuard;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService.Outcome;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityPort;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityUnavailableException;
import dev.kpssos.platform.questionbank.application.ExamVersionLookup;
import dev.kpssos.platform.questionbank.application.QuestionBankAuthoringService;
import dev.kpssos.platform.questionbank.baseline.BaselineQuestionImporter;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionDelivery;
import dev.kpssos.platform.questionbank.derivation.DerivedQuestionArtifacts;
import dev.kpssos.platform.questionbank.derivation.PostgresQuestionVersionSecretReader;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import dev.kpssos.platform.questionbank.derivation.QuestionVersionSecretReader;
import dev.kpssos.platform.questionbank.domain.QuestionBankCommandException;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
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
 * W5-W exit evidence (WAVE5_EXECUTION_BRIEF §7 W3-9 / W4-9): the full application with EVERY Wave 5 switch on, against
 * real PostgreSQL 17 — Knowledge Engine + its operator backfill, Question Bank + its secure reader, and the Exam Catalog.
 *
 * <ul>
 *   <li>the operator backfill runs ONCE at startup through its own import-only pool and completes the W5-F synthetic
 *       snapshot (watermark 7);
 *   <li>the Question Bank's concept-usability port is the Knowledge Engine adapter and answers through the REAL query
 *       service and read model (USABLE / NOT_USABLE + redirect / UNKNOWN), and maps SHADOW_NOT_READY to its not-ready
 *       failure while a backfill run is in flight;
 *   <li>the exam-version port reads the in-process Exam Catalog;
 *   <li>a question is authored, reviewed and published through the real ports; the deriver then reads its answer key
 *       through the SECURE pool and learner delivery serves only the learner-safe artifact; an unusable concept and an
 *       unknown exam version are refused.
 * </ul>
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(Wave5CompositionAppIT.ItBeans.class)
class Wave5CompositionAppIT {

  private static final String KE_ROLE = "kpss_knowledge_engine_app";
  private static final String KE_BACKFILL_ROLE = "kpss_knowledge_engine_backfill";
  private static final String QB_ROLE = "kpss_question_bank_app";
  private static final String QB_SECURE_ROLE = "kpss_question_bank_secure";
  private static final String EXAM_ROLE = "kpss_exam_catalog_app";
  // synthetic — never real secrets
  private static final String KE_PW = "syn_w5w_ke_pw";
  private static final String KE_BACKFILL_PW = "syn_w5w_ke_bf_pw";
  private static final String QB_PW = "syn_w5w_qb_pw";
  private static final String QB_SECURE_PW = "syn_w5w_qb_sec_pw";
  private static final String EXAM_PW = "syn_w5w_exam_pw";
  private static final String RUN_KEY = "w5w-composition-it";

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_w5w")
          .withUsername("w5w_admin")
          .withPassword("w5w_admin_pw");

  private static final Path SNAPSHOT;

  static {
    DB.start();
    // every context role exists BEFORE the migrations run, so V016 / V017 / the exam catalog grants provision them
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      String[][] roles = {
        {KE_ROLE, KE_PW}, {KE_BACKFILL_ROLE, KE_BACKFILL_PW}, {QB_ROLE, QB_PW}, {QB_SECURE_ROLE, QB_SECURE_PW}, {EXAM_ROLE, EXAM_PW}
      };
      for (String[] r : roles) {
        s.execute("DROP ROLE IF EXISTS " + r[0]);
        s.execute("CREATE ROLE " + r[0] + " LOGIN PASSWORD '" + r[1] + "'");
      }
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the Wave 5 context roles", e);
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
    registry.add("kpss.platform.questionbank.secure-datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.questionbank.secure-datasource.username", () -> QB_SECURE_ROLE);
    registry.add("kpss.platform.questionbank.secure-datasource.password", () -> QB_SECURE_PW);
    registry.add("kpss.platform.examcatalog.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.examcatalog.datasource.username", () -> EXAM_ROLE);
    registry.add("kpss.platform.examcatalog.datasource.password", () -> EXAM_PW);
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

  private static KeGetConceptUsabilityRequest usability(String... ids) {
    KeGetConceptUsabilityRequest r = new KeGetConceptUsabilityRequest();
    r.setConceptIds(List.of(ids));
    return r;
  }

  private static boolean rolesGranted;

  private void grantRolesOnce() {
    if (!rolesGranted) {
      QuestionBankRequests.grantRoles(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
      rolesGranted = true;
    }
  }

  private ExamVersion kpssExam() {
    return context.getBean(ExamCatalogPublicationService.class).importFromExamSource("w5w-composition-it");
  }

  @Test
  void everyContextPoolIsWiredAndEachBeanBindsItsOwnIdentity() {
    assertThat(context.getBeanNamesForType(ContextBoundDataSource.class))
        .containsExactlyInAnyOrder(
            "knowledgeEngineDataSource",
            "knowledgeEngineBackfillDataSource",
            "questionBankDataSource",
            "questionBankSecureDataSource",
            "examCatalogDataSource");
    ContextBoundDataSource backfillPool = context.getBean("knowledgeEngineBackfillDataSource", ContextBoundDataSource.class);
    assertThat(backfillPool.contextName()).isEqualTo(AuthoringBackfillService.BACKFILL_CONTEXT);
    assertThat(backfillPool.jdbc().sql("SELECT current_user").query(String.class).single()).isEqualTo(KE_BACKFILL_ROLE);
    assertThat(context.getBean(AuthoringBackfillService.class).dataSource()).isSameAs(backfillPool);
    assertThat(context.getBean(ConceptUsabilityPort.class)).isInstanceOf(KnowledgeEngineConceptUsabilityPort.class);
    assertThat(context.getBean(ExamVersionLookup.class)).isInstanceOf(InProcessExamVersionLookup.class);
    assertThat(context.getBean(QuestionVersionSecretReader.class)).isInstanceOf(PostgresQuestionVersionSecretReader.class);
    // W5-W2: the backfill-role guard rides the backfill wiring; the baseline import and the Curriculum bridge have their
    // own switches / contexts, which are off here — the Question Bank being wired is not enough
    assertThat(context.getBeanNamesForType(KnowledgeEngineBackfillPrivilegeGuard.class)).containsExactly("knowledgeEngineBackfillPrivilegeGuard");
    assertThat(context.getBeanNamesForType(BaselineQuestionImporter.class)).isEmpty();
    assertThat(context.getBeanNamesForType(QuestionBankBaselineImportRunner.class)).isEmpty();
    assertThat(context.getBeanNamesForType(KnowledgeEngineConceptCatalogs.class)).isEmpty();
  }

  @Test
  void aShadowIntegrityFailureIsLoggedAndCountedBeforeItIsMappedToNotReady() throws Exception {
    // a redirect cycle is a state Core's M-09 rule forbids: the query fails its integrity check
    try (Connection c = admin(); Statement s = c.createStatement()) {
      s.execute(
          "INSERT INTO knowledge_engine.concept_redirect (from_concept_id, to_concept_id) VALUES ('"
              + KnowledgeEngineSnapshotPages.DRAFT + "', '" + KnowledgeEngineSnapshotPages.DEPRECATED + "'), ('"
              + KnowledgeEngineSnapshotPages.DEPRECATED + "', '" + KnowledgeEngineSnapshotPages.DRAFT + "')");
    }
    long before = integrityFailures();
    try {
      assertThatThrownBy(() -> context.getBean(ConceptUsabilityPort.class).getConceptUsability(usability(KnowledgeEngineSnapshotPages.DRAFT)))
          .isInstanceOf(ConceptUsabilityUnavailableException.class)
          .hasCauseInstanceOf(dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityIntegrityException.class);
      assertThat(integrityFailures()).as("the integrity counter moved before the not-ready mapping").isEqualTo(before + 1);
    } finally {
      try (Connection c = admin(); Statement s = c.createStatement()) {
        s.execute(
            "DELETE FROM knowledge_engine.concept_redirect WHERE from_concept_id IN ('"
                + KnowledgeEngineSnapshotPages.DRAFT + "', '" + KnowledgeEngineSnapshotPages.DEPRECATED + "')");
      }
    }
  }

  private long integrityFailures() {
    return context.getBean(InMemoryMetricReader.class).collectAllMetrics().stream()
        .filter(m -> m.getName().equals(KnowledgeEngineConceptUsabilityPort.INTEGRITY_METRIC))
        .flatMap(m -> m.getLongSumData().getPoints().stream())
        .mapToLong(p -> p.getValue())
        .sum();
  }

  @Test
  void theOperatorBackfillRanOnceAtStartupAndCompletedTheSnapshot() throws Exception {
    var result = context.getBean(KnowledgeEngineBackfillRunner.class).lastResult();
    assertThat(result).isNotNull();
    assertThat(result.runKey()).isEqualTo(RUN_KEY);
    assertThat(result.outcome()).isEqualTo(Outcome.COMPLETED);
    assertThat(result.watermark()).isEqualTo(KnowledgeEngineSnapshotPages.WATERMARK);
    assertThat(result.contentVersionsMinted()).isEqualTo(6);
    try (Connection c = admin();
        PreparedStatement s = c.prepareStatement("SELECT status, watermark FROM knowledge_engine.backfill_checkpoint WHERE run_key = ?")) {
      s.setString(1, RUN_KEY);
      try (ResultSet rs = s.executeQuery()) {
        assertThat(rs.next()).isTrue();
        assertThat(rs.getString(1)).isEqualTo("completed");
        assertThat(rs.getLong(2)).isEqualTo(KnowledgeEngineSnapshotPages.WATERMARK);
      }
    }
    // a re-run of the completed key is a verified no-op (the operator may restart with the switch still on)
    assertThat(context.getBean(AuthoringBackfillService.class).run(RUN_KEY).outcome()).isEqualTo(Outcome.ALREADY_COMPLETED);
  }

  @Test
  void theKnowledgeEngineBackedPortAnswersThroughTheRealQueryService() {
    String unknown = "00000000-0000-4000-8000-0000000c0fff";
    KeGetConceptUsabilityResponse response =
        context
            .getBean(ConceptUsabilityPort.class)
            .getConceptUsability(
                usability(
                    unknown,
                    KnowledgeEngineSnapshotPages.DRAFT,
                    KnowledgeEngineSnapshotPages.REDIRECTED,
                    KnowledgeEngineSnapshotPages.USABLE,
                    KnowledgeEngineSnapshotPages.DEPRECATED));
    assertThat(response.getAppliedSequence()).isEqualTo(KnowledgeEngineSnapshotPages.WATERMARK);
    Map<String, KeConceptUsability> byId = new java.util.HashMap<>();
    response.getConcepts().forEach(c -> byId.put(c.getConceptId(), c));
    assertThat(byId.get(KnowledgeEngineSnapshotPages.USABLE).getUsability()).isEqualTo(KeConceptUsabilityVerdict.USABLE);
    assertThat(byId.get(KnowledgeEngineSnapshotPages.REDIRECTED).getUsability()).isEqualTo(KeConceptUsabilityVerdict.NOTUSABLE);
    assertThat(byId.get(KnowledgeEngineSnapshotPages.REDIRECTED).getRedirectToConceptId()).isEqualTo(KnowledgeEngineSnapshotPages.USABLE);
    assertThat(byId.get(KnowledgeEngineSnapshotPages.DEPRECATED).getUsability()).isEqualTo(KeConceptUsabilityVerdict.NOTUSABLE);
    assertThat(byId.get(KnowledgeEngineSnapshotPages.DRAFT).getUsability()).isEqualTo(KeConceptUsabilityVerdict.NOTUSABLE);
    assertThat(byId.get(unknown).getUsability()).isEqualTo(KeConceptUsabilityVerdict.UNKNOWN);
    assertThat(response.getConcepts()).hasSize(5);
  }

  @Test
  void aBackfillRunInFlightTurnsThePortNotReady() throws Exception {
    try (Connection c = admin(); Statement s = c.createStatement()) {
      s.execute(
          "INSERT INTO knowledge_engine.backfill_checkpoint (run_key, watermark, status, started_at, updated_at)"
              + " VALUES ('w5w-in-flight', 8, 'in_progress', now(), now())");
    }
    try {
      assertThatThrownBy(() -> context.getBean(ConceptUsabilityPort.class).getConceptUsability(usability(KnowledgeEngineSnapshotPages.USABLE)))
          .isInstanceOf(ConceptUsabilityUnavailableException.class)
          .hasMessage("SHADOW_NOT_READY");
    } finally {
      try (Connection c = admin(); Statement s = c.createStatement()) {
        s.execute("DELETE FROM knowledge_engine.backfill_checkpoint WHERE run_key = 'w5w-in-flight'");
      }
    }
    assertThat(context.getBean(ConceptUsabilityPort.class).getConceptUsability(usability(KnowledgeEngineSnapshotPages.USABLE)).getConcepts())
        .singleElement()
        .satisfies(c -> assertThat(c.getUsability()).isEqualTo(KeConceptUsabilityVerdict.USABLE));
  }

  @Test
  void theExamLookupReadsTheInProcessCatalog() {
    ExamVersion exam = kpssExam();
    GetExamVersionRequest request = new GetExamVersionRequest();
    request.setId(exam.id().toString());
    var answered = context.getBean(ExamVersionLookup.class).getExamVersion(request).orElseThrow().getExamVersion();
    assertThat(answered.getId()).isEqualTo(exam.id().toString());
    assertThat(answered.getExamDefinitionId()).isEqualTo(exam.examDefinitionId().toString());
    assertThat(answered.getSections()).hasSameSizeAs(exam.sections());
    assertThat(answered.getSections()).extracting(s -> s.getCurriculumSubjectId())
        .containsExactlyInAnyOrderElementsOf(exam.sections().stream().map(s -> s.curriculumSubjectId().toString()).toList());
    request.setId(UUID.randomUUID().toString());
    assertThat(context.getBean(ExamVersionLookup.class).getExamVersion(request)).isEmpty();
  }

  @Test
  void aQuestionIsPublishedThroughTheRealPortsAndItsAnswerKeyIsReadOnlyThroughTheSecurePool() throws Exception {
    grantRolesOnce();
    ExamVersion exam = kpssExam();
    String examVersion = exam.id().toString();
    String subject = exam.sections().get(0).curriculumSubjectId().toString();
    QuestionBankAuthoringService authoring = context.getBean(QuestionBankAuthoringService.class);
    UUID question = UUID.randomUUID();

    authoring.create(
        QuestionBankRequests.as(QuestionBankRequests.AUTHOR),
        QuestionBankRequests.create(
            question, QuestionBankRequests.draft(List.of(KnowledgeEngineSnapshotPages.USABLE), List.<String[]>of(new String[] {examVersion, subject}))));
    authoring.submitForReview(QuestionBankRequests.as(QuestionBankRequests.AUTHOR), QuestionBankRequests.submit(question, 1));
    authoring.review(QuestionBankRequests.as(QuestionBankRequests.REVIEWER), QuestionBankRequests.approve(question, 1));
    QuestionBankPublishQuestionResponse published =
        authoring.publish(QuestionBankRequests.as(QuestionBankRequests.RELEASE_MANAGER), QuestionBankRequests.publish(question, 1));
    assertThat(published.getPublishSequence()).isEqualTo(1);
    UUID version = UUID.fromString(published.getQuestionVersionId());

    // the secure grading artifact needs the answer key: read through the secure pool only
    DerivedQuestionArtifacts derived = context.getBean(QuestionArtifactDeriver.class).derive(version).orElseThrow();
    assertThat(derived.grading().questionVersionId()).isEqualTo(version);
    assertThat(derived.grading().contentHash()).isEqualTo(published.getContentHash());
    assertThat(derived.learner().toJson()).doesNotContainKey("correctOptionId");

    // learner delivery serves the learner-safe artifact; no answer key in its serialized form
    Map<String, Object> learner = context.getBean(LearnerQuestionDelivery.class).learnerArtifactJson(version).orElseThrow();
    String serialized = new ObjectMapper().writeValueAsString(learner);
    assertThat(serialized).doesNotContain("correctOptionId").doesNotContain("answerKey").doesNotContain("unreleasedRationale");
    assertThat(context.getBean(LearnerQuestionDelivery.class).attemptSnapshotJson(version)).isPresent();
  }

  @Test
  void anUnusableConceptAndAnUnknownExamVersionAreRefusedThroughTheRealPorts() {
    grantRolesOnce();
    QuestionBankAuthoringService authoring = context.getBean(QuestionBankAuthoringService.class);

    UUID redirected = UUID.randomUUID();
    authoring.create(
        QuestionBankRequests.as(QuestionBankRequests.AUTHOR),
        QuestionBankRequests.create(redirected, QuestionBankRequests.draft(List.of(KnowledgeEngineSnapshotPages.REDIRECTED), List.of())));
    assertThatThrownBy(() -> authoring.submitForReview(QuestionBankRequests.as(QuestionBankRequests.AUTHOR), QuestionBankRequests.submit(redirected, 1)))
        .isInstanceOfSatisfying(
            QuestionBankCommandException.class, e -> assertThat(e.failure()).isEqualTo(QuestionBankCommandFailureCode.CONCEPTNOTUSABLE));

    UUID unknownExam = UUID.randomUUID();
    authoring.create(
        QuestionBankRequests.as(QuestionBankRequests.AUTHOR),
        QuestionBankRequests.create(
            unknownExam,
            QuestionBankRequests.draft(
                List.of(KnowledgeEngineSnapshotPages.USABLE),
                List.<String[]>of(new String[] {UUID.randomUUID().toString(), UUID.randomUUID().toString()}))));
    assertThatThrownBy(() -> authoring.submitForReview(QuestionBankRequests.as(QuestionBankRequests.AUTHOR), QuestionBankRequests.submit(unknownExam, 1)))
        .isInstanceOfSatisfying(
            QuestionBankCommandException.class, e -> assertThat(e.failure()).isEqualTo(QuestionBankCommandFailureCode.EXAMMAPPINGINVALID));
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
