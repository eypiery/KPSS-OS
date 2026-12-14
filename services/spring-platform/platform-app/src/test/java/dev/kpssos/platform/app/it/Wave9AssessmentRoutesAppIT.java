package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.BeanDescription;
import com.fasterxml.jackson.databind.DeserializationConfig;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JavaType;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.deser.BeanDeserializerModifier;
import com.fasterxml.jackson.databind.module.SimpleModule;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import dev.kpssos.contracts.generated.HistoricalResultSection;
import dev.kpssos.contracts.generated.HistoricalResultView;
import dev.kpssos.contracts.generated.LearnerAttemptQuestion;
import dev.kpssos.contracts.generated.LearnerAttemptResponse;
import dev.kpssos.contracts.generated.LearnerAttemptView;
import dev.kpssos.contracts.generated.LearnerResultSection;
import dev.kpssos.contracts.generated.LearnerResultView;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.assessment.transport.AssessmentResultsController;
import dev.kpssos.platform.app.assessment.transport.AssessmentResultsReader;
import dev.kpssos.platform.app.assessment.transport.AttemptController;
import dev.kpssos.platform.app.assessment.transport.AttemptRoutesConfiguration;
import dev.kpssos.platform.app.assessment.transport.AttemptWireMapper;
import dev.kpssos.platform.app.assessment.transport.ResultsRouteConfiguration;
import dev.kpssos.platform.assessment.AssessmentSchema;
import dev.kpssos.platform.examcatalog.CanonicalKpssExamSource;
import dev.kpssos.platform.examcatalog.ExamCatalogPublicationService;
import dev.kpssos.platform.examcatalog.ExamCatalogRepository;
import dev.kpssos.platform.examcatalog.PostgresExamCatalogRepository;
import dev.kpssos.platform.examcatalog.scoring.BundledScoringPolicySource;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyRegistration;
import dev.kpssos.platform.examcatalog.scoring.PostgresExamScoringPolicyRepository;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import dev.kpssos.platform.preparation.BaselineTarget;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * W9-P exit evidence (WAVE9_EXECUTION_BRIEF §2 T9 / T10, §4 W9-P): the REAL {@link PlatformApplication} against real
 * PostgreSQL 17 with every committed migration (V001..V022), real least-privilege roles, Exam Catalog KPSS v1 +
 * scoring policy, Preparation baseline, Assessment-owned pinned questions + grading keys, and Stage-1 + JWKS auth.
 *
 * <ul>
 *   <li>disabled by default (and explicit {@code false}) → 404 on every route, no transport beans;
 *   <li>switch on without required Assessment context / engine → fail-closed startup refusal;
 *   <li>caller policy T9: non-{@code core} → 403 and missing/bad JWT → 401 before input parsing;
 *   <li>no baseline Preparation → 404 {@code PREPARATION_NOT_ESTABLISHED} (nothing written);
 *   <li>full attempt lifecycle: start → answer → replace before submit → GET → submit (idempotent) → 409 after submit;
 *   <li>every response is {@code no-store}, validates strictly against W9-C contracts (strict Jackson + Draft 2020-12 +
 *       cross-element integrity), has an empty recursive key-ban scan, and never exposes {@code correct_option_id} bytes;
 *   <li>cross-user access → 404; {@code GET /results} returns only {@code sub}'s rows;
 *   <li>datastore outage → 503 {@code SERVICE_UNAVAILABLE} and recovers.
 * </ul>
 *
 * <p>Every credential is an obviously synthetic test string. Fails, never skips, without Docker.
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class Wave9AssessmentRoutesAppIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final JwksTestFixture JWKS = new JwksTestFixture();
  private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

  private static final String ASSESSMENT_ROLE = AssessmentSchema.RUNTIME_ROLE;
  private static final String GRADER_ROLE = AssessmentSchema.GRADER_ROLE;
  private static final String PREPARATION_ROLE = "kpss_preparation_app";
  private static final String EXAM_CATALOG_ROLE = "kpss_exam_catalog_app";
  private static final String ROLE_PW = "syn_w9p_role_pw"; // synthetic — never a real secret

  private static final String CORE_CREDENTIAL = "synthetic-w9p-core-credential";
  private static final String READ_API_CREDENTIAL = "synthetic-w9p-read-api-credential";
  private static final String CONTENT_API_CREDENTIAL = "synthetic-w9p-content-api-credential";
  private static final String LEGACY_SECRET = "synthetic-w9p-legacy-secret";

  private static final UUID LEARNER_A = UUID.fromString("9f000000-0000-4000-8000-000000000001");
  private static final UUID LEARNER_B = UUID.fromString("9f000000-0000-4000-8000-000000000002");
  private static final UUID LEARNER_NO_BASELINE = UUID.fromString("9f000000-0000-4000-8000-000000000003");

  private static final UUID SENTINEL_QV = UUID.fromString("9f100000-0000-4000-8000-000000000099");
  private static final UUID SENTINEL_OPT_A = UUID.fromString("9f200000-0000-4000-8000-000000000001");
  private static final UUID SENTINEL_OPT_B = UUID.fromString("9f200000-0000-4000-8000-000000000002");
  private static final UUID SENTINEL_CORRECT_OPTION = UUID.fromString("9f999999-9999-4999-8999-deadbeef9999");

  private static final String ASSESSMENT_SCHEMA = "contracts/schema/shared/assessment.v1.json";
  private static final String PINNED_FIXTURE = "services/spring-platform/platform-assessment/src/test/resources/w9e/pinned-baseline-questions.v1.json";

  private static final Pattern FORBIDDEN_KEY =
      Pattern.compile(
          "^(answer.*|correct.*|is_?correct|rubric.*|unreleased.*|rationale_?unreleased|answer_?rationale|solution.*|grading.*"
              + "|explanation.*|why_?wrong|distractors?|misconception.*|scoring.*)$",
          Pattern.CASE_INSENSITIVE);

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_w9p")
          .withUsername("w9p_admin")
          .withPassword("w9p_admin_pw");

  private static final List<PinnedFixture> PINNED = new ArrayList<>();
  private static final List<String> ALL_CORRECT_OPTION_IDS = new ArrayList<>();
  private static ConfigurableApplicationContext enabledCtx;

  static {
    DB.start();
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      for (String role : List.of(ASSESSMENT_ROLE, GRADER_ROLE, PREPARATION_ROLE, EXAM_CATALOG_ROLE)) {
        s.execute("DROP ROLE IF EXISTS " + role);
        s.execute("CREATE ROLE " + role + " LOGIN PASSWORD '" + ROLE_PW + "'");
      }
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision W9-P roles", e);
    }
  }

  @AfterAll
  static void stop() {
    if (enabledCtx != null) enabledCtx.close();
    DB.stop();
  }

  // ---- 1. disabled by default & fail-closed startup -----------------------------------------------------------------

  @Test
  @Order(1)
  void disabledRoutesReturn404AndCarryNoTransportBeans_andMissingEngineRefusesStartup() throws Exception {
    // Boot once with all contexts wired and switches OMITTED -> runs Flyway V001..V022 as a bonus!
    Map<String, String> defaultOff = wiredProps();
    try (ConfigurableApplicationContext ctx = boot(defaultOff)) {
      assertThat(ctx.getBeanNamesForType(AttemptController.class)).isEmpty();
      assertThat(ctx.getBeanNamesForType(AssessmentResultsController.class)).isEmpty();
      assertThat(ctx.getBeanNamesForType(AttemptRoutesConfiguration.class)).isEmpty();
      assertThat(ctx.getBeanNamesForType(ResultsRouteConfiguration.class)).isEmpty();
      assertThat(ctx.getBeanNamesForType(AttemptWireMapper.class)).isEmpty();
      assertThat(ctx.getBeanNamesForType(AssessmentResultsReader.class)).isEmpty();

      assertAllDisabled404(ctx);
    }

    // Seed Exam Catalog, Preparation baselines, pinned questions, and baseline results once DB is migrated
    seedCatalogAndBaselines();

    // Explicit false behaves identically to missing
    Map<String, String> explicitOff = wiredProps();
    explicitOff.put(AttemptRoutesConfiguration.ENABLED_PROPERTY, "false");
    explicitOff.put(ResultsRouteConfiguration.ENABLED_PROPERTY, "false");
    try (ConfigurableApplicationContext ctx = boot(explicitOff)) {
      assertThat(ctx.getBeanNamesForType(AttemptController.class)).isEmpty();
      assertThat(ctx.getBeanNamesForType(AssessmentResultsController.class)).isEmpty();
      assertAllDisabled404(ctx);
    }

    // Fail-closed startup when attempt-routes.enabled=true without the attempt engine
    Map<String, String> missingGrader = wiredProps();
    missingGrader.remove("kpss.platform.assessment.grading-datasource.jdbc-url");
    missingGrader.put(AttemptRoutesConfiguration.ENABLED_PROPERTY, "true");
    assertRefusedStartup(missingGrader, AttemptRoutesConfiguration.ENABLED_PROPERTY + "=true requires the Assessment attempt engine");

    // Fail-closed startup when results-route.enabled=true without the Assessment runtime pool
    Map<String, String> missingAssessment = baseProps();
    missingAssessment.put(ResultsRouteConfiguration.ENABLED_PROPERTY, "true");
    assertRefusedStartup(missingAssessment, ResultsRouteConfiguration.ENABLED_PROPERTY + "=true requires the Assessment context");
  }

  private static void assertAllDisabled404(ConfigurableApplicationContext ctx) throws Exception {
    Map<String, String> auth = coreFor(LEARNER_A);
    assertThat(post(ctx, AttemptController.BASE_PATH, auth, "{\"questionVersionIds\":[\"" + SENTINEL_QV + "\"]}").statusCode())
        .isEqualTo(404);
    UUID randomAttempt = UUID.randomUUID();
    assertThat(get(ctx, AttemptController.BASE_PATH + "/" + randomAttempt, auth).statusCode()).isEqualTo(404);
    assertThat(put(ctx, AttemptController.BASE_PATH + "/" + randomAttempt + "/answers/" + SENTINEL_QV, auth, "{\"selectedOptionId\":null}").statusCode())
        .isEqualTo(404);
    assertThat(post(ctx, AttemptController.BASE_PATH + "/" + randomAttempt + "/submit", auth, null).statusCode()).isEqualTo(404);
    assertThat(get(ctx, AssessmentResultsController.PATH, auth).statusCode()).isEqualTo(404);
  }

  private static void assertRefusedStartup(Map<String, String> props, String messagePart) {
    assertThatThrownBy(() -> boot(props).close())
        .satisfies(
            failure -> {
              boolean matched = false;
              for (Throwable t = failure; t != null; t = t.getCause()) {
                if (t instanceof PlatformConfigurationException && t.getMessage() != null && t.getMessage().contains(messagePart)) {
                  matched = true;
                }
              }
              assertThat(matched).as("expected PlatformConfigurationException containing '%s'", messagePart).isTrue();
            });
  }

  // ---- 2. T9 caller policy (non-core -> 403, missing/bad JWT -> 401) ------------------------------------------------

  @Test
  @Order(2)
  void nonCoreIs403AndMissingOrBadJwtIs401AcrossAllFiveRoutes() throws Exception {
    ConfigurableApplicationContext ctx = enabled();
    String id = UUID.randomUUID().toString();

    List<Map<String, String>> nonCoreHeaders =
        List.of(
            Map.of(),
            Map.of("authorization", "Bearer " + JWKS.validToken(LEARNER_A)),
            withBearer(workload("read-api", READ_API_CREDENTIAL), JWKS.validToken(LEARNER_A)),
            withBearer(workload("content-api", CONTENT_API_CREDENTIAL), JWKS.validToken(LEARNER_A)),
            withBearer(workload("core", "wrong-credential"), JWKS.validToken(LEARNER_A)),
            withBearer(workload("stage0-legacy", LEGACY_SECRET), JWKS.validToken(LEARNER_A)),
            withBearer(workload(null, CORE_CREDENTIAL), JWKS.validToken(LEARNER_A)));

    for (Map<String, String> h : nonCoreHeaders) {
      assertThat(post(ctx, AttemptController.BASE_PATH, h, "malformed").statusCode()).isEqualTo(403);
      assertThat(put(ctx, AttemptController.BASE_PATH + "/NOT-UUID/answers/NOT-UUID", h, "malformed").statusCode()).isEqualTo(403);
      assertThat(post(ctx, AttemptController.BASE_PATH + "/" + id + "/submit", h, null).statusCode()).isEqualTo(403);
      assertThat(get(ctx, AttemptController.BASE_PATH + "/NOT-UUID", h).statusCode()).isEqualTo(403);
      assertThat(get(ctx, AssessmentResultsController.PATH + "?userId=" + LEARNER_A, h).statusCode()).isEqualTo(403);
    }

    List<Map<String, String>> badJwtHeaders =
        List.of(
            workload("core", CORE_CREDENTIAL),
            withBearer(workload("core", CORE_CREDENTIAL), JWKS.expiredToken(LEARNER_A)),
            withBearer(workload("core", CORE_CREDENTIAL), JWKS.forgedSignatureToken(LEARNER_A)),
            withBearer(workload("core", CORE_CREDENTIAL), JWKS.wrongIssuerToken(LEARNER_A)),
            withBearer(workload("core", CORE_CREDENTIAL), JWKS.wrongAudienceToken(LEARNER_A)),
            withBearer(workload("core", CORE_CREDENTIAL), JWKS.nonUuidSubToken()),
            withBearer(workload("core", CORE_CREDENTIAL), JWKS.missingSubToken()),
            withBearer(workload("core", CORE_CREDENTIAL), "not-a-jwt"));

    for (Map<String, String> h : badJwtHeaders) {
      assertThat(post(ctx, AttemptController.BASE_PATH, h, "malformed").statusCode()).isEqualTo(401);
      assertThat(put(ctx, AttemptController.BASE_PATH + "/NOT-UUID/answers/NOT-UUID", h, "malformed").statusCode()).isEqualTo(401);
      assertThat(post(ctx, AttemptController.BASE_PATH + "/" + id + "/submit", h, null).statusCode()).isEqualTo(401);
      assertThat(get(ctx, AttemptController.BASE_PATH + "/NOT-UUID", h).statusCode()).isEqualTo(401);
      assertThat(get(ctx, AssessmentResultsController.PATH + "?userId=" + LEARNER_A, h).statusCode()).isEqualTo(401);
    }
  }

  // ---- 3. no baseline Preparation -> 404 PREPARATION_NOT_ESTABLISHED -----------------------------------------------

  @Test
  @Order(3)
  void learnerWithoutBaselinePreparationIsRefused404AndWritesNothing() throws Exception {
    ConfigurableApplicationContext ctx = enabled();
    long before = count("SELECT count(*) FROM assessment.attempt WHERE user_id = ?::uuid", LEARNER_NO_BASELINE.toString());
    HttpResponse<String> r =
        post(
            ctx,
            AttemptController.BASE_PATH,
            coreFor(LEARNER_NO_BASELINE),
            "{\"questionVersionIds\":[\"" + PINNED.get(0).questionVersionId() + "\"]}");
    assertThat(r.statusCode()).isEqualTo(404);
    JsonNode body = JSON.readTree(r.body());
    assertThat(body.get("code").asText()).isEqualTo("PREPARATION_NOT_ESTABLISHED");
    assertThat(body.get("category").asText()).isEqualTo("NOT_FOUND");
    assertThat(count("SELECT count(*) FROM assessment.attempt WHERE user_id = ?::uuid", LEARNER_NO_BASELINE.toString())).isEqualTo(before);
  }

  // ---- 4. full attempt lifecycle, contract conformance, key ban, sentinel, cross-user 404 ---------------------------

  @Test
  @Order(4)
  void fullLifecycleContractConformanceSentinelAndCrossUserIsolation() throws Exception {
    ConfigurableApplicationContext ctx = enabled();
    assertThat(PINNED).hasSizeGreaterThanOrEqualTo(4);
    PinnedFixture q0 = PINNED.get(0);
    PinnedFixture q1 = PINNED.get(1);
    PinnedFixture q2 = PINNED.get(2);
    PinnedFixture q3 = PINNED.get(3);

    String startBody =
        JSON.writeValueAsString(
            Map.of(
                "questionVersionIds",
                List.of(
                    q0.questionVersionId().toString(),
                    q1.questionVersionId().toString(),
                    q2.questionVersionId().toString(),
                    q3.questionVersionId().toString())));

    // 4a. Start attempt
    HttpResponse<String> started = post(ctx, AttemptController.BASE_PATH, coreFor(LEARNER_A), startBody);
    assertThat(started.statusCode()).isEqualTo(201);
    assertNoStore(started);
    JsonNode startJson = assertValidLearnerAttemptView(started.body());
    String attemptId = startJson.get("attemptId").asText();
    assertThat(startJson.get("status").asText()).isEqualTo("STARTED");
    assertThat(startJson.get("questions")).hasSize(4);
    assertThat(startJson.get("responses")).isEmpty();

    // 4b. Answer Q0 wrong -> replace Q0 right; answer Q1 wrong; answer Q2 blank (null); leave Q3 unanswered
    UUID q0Wrong = q0.optionIds().stream().filter(o -> !o.equals(q0.correctOptionId())).findFirst().orElseThrow();
    UUID q1Wrong = q1.optionIds().stream().filter(o -> !o.equals(q1.correctOptionId())).findFirst().orElseThrow();

    HttpResponse<String> put0a =
        put(ctx, AttemptController.BASE_PATH + "/" + attemptId + "/answers/" + q0.questionVersionId(), coreFor(LEARNER_A), "{\"selectedOptionId\":\"" + q0Wrong + "\"}");
    assertThat(put0a.statusCode()).isEqualTo(200);
    assertNoStore(put0a);
    assertValidLearnerAttemptView(put0a.body());

    HttpResponse<String> put0b =
        put(ctx, AttemptController.BASE_PATH + "/" + attemptId + "/answers/" + q0.questionVersionId(), coreFor(LEARNER_A), "{\"selectedOptionId\":\"" + q0.correctOptionId() + "\"}");
    assertThat(put0b.statusCode()).isEqualTo(200);
    assertNoStore(put0b);
    JsonNode afterReplace = assertValidLearnerAttemptView(put0b.body());
    assertThat(afterReplace.get("responses")).hasSize(1);
    assertThat(afterReplace.get("responses").get(0).get("selectedOptionId").asText()).isEqualTo(q0.correctOptionId().toString());

    assertThat(
            put(ctx, AttemptController.BASE_PATH + "/" + attemptId + "/answers/" + q1.questionVersionId(), coreFor(LEARNER_A), "{\"selectedOptionId\":\"" + q1Wrong + "\"}")
                .statusCode())
        .isEqualTo(200);
    assertThat(
            put(ctx, AttemptController.BASE_PATH + "/" + attemptId + "/answers/" + q2.questionVersionId(), coreFor(LEARNER_A), "{\"selectedOptionId\":null}")
                .statusCode())
        .isEqualTo(200);

    // 4c. GET attempt before submit
    HttpResponse<String> fetched = get(ctx, AttemptController.BASE_PATH + "/" + attemptId, coreFor(LEARNER_A));
    assertThat(fetched.statusCode()).isEqualTo(200);
    assertNoStore(fetched);
    JsonNode fetchedJson = assertValidLearnerAttemptView(fetched.body());
    assertThat(fetchedJson.get("status").asText()).isEqualTo("STARTED");
    assertThat(fetchedJson.get("responses")).hasSize(3);

    // 4d. Cross-user access -> 404 NOT_FOUND on GET, PUT, POST submit
    for (HttpResponse<String> cross :
        List.of(
            get(ctx, AttemptController.BASE_PATH + "/" + attemptId, coreFor(LEARNER_B)),
            put(ctx, AttemptController.BASE_PATH + "/" + attemptId + "/answers/" + q0.questionVersionId(), coreFor(LEARNER_B), "{\"selectedOptionId\":null}"),
            post(ctx, AttemptController.BASE_PATH + "/" + attemptId + "/submit", coreFor(LEARNER_B), null))) {
      assertThat(cross.statusCode()).isEqualTo(404);
      assertThat(JSON.readTree(cross.body()).get("code").asText()).isEqualTo("NOT_FOUND");
      assertThat(cross.body()).doesNotContain(attemptId).doesNotContain(q0.correctOptionId().toString());
    }

    // 4e. Submit -> 200 LearnerResultView (idempotent) + sentinel check (no correct_option_id bytes)
    HttpResponse<String> submitted = post(ctx, AttemptController.BASE_PATH + "/" + attemptId + "/submit", coreFor(LEARNER_A), null);
    assertThat(submitted.statusCode()).isEqualTo(200);
    assertNoStore(submitted);
    JsonNode resultJson = assertValidLearnerResultView(submitted.body());
    assertThat(resultJson.get("attemptId").asText()).isEqualTo(attemptId);
    assertNoCorrectOptionIdBytes(submitted.body());

    HttpResponse<String> submittedAgain = post(ctx, AttemptController.BASE_PATH + "/" + attemptId + "/submit", coreFor(LEARNER_A), null);
    assertThat(submittedAgain.statusCode()).isEqualTo(200);
    assertThat(JSON.readTree(submittedAgain.body())).isEqualTo(resultJson);
    assertThat(count("SELECT count(*) FROM assessment.assessment_result WHERE attempt_id = ?::uuid", attemptId)).isEqualTo(1L);
    assertThat(count("SELECT count(*) FROM assessment.platform_outbox WHERE aggregate_id = ?", attemptId)).isEqualTo(1L);

    // 4f. Re-answer after submit -> 409 ATTEMPT_ALREADY_SUBMITTED
    HttpResponse<String> afterSubmit =
        put(ctx, AttemptController.BASE_PATH + "/" + attemptId + "/answers/" + q0.questionVersionId(), coreFor(LEARNER_A), "{\"selectedOptionId\":\"" + q0Wrong + "\"}");
    assertThat(afterSubmit.statusCode()).isEqualTo(409);
    assertThat(JSON.readTree(afterSubmit.body()).get("code").asText()).isEqualTo("ATTEMPT_ALREADY_SUBMITTED");

    // 4g. GET attempt after submit -> SUBMITTED, identical learner-safe shape, no key
    HttpResponse<String> fetchedAfter = get(ctx, AttemptController.BASE_PATH + "/" + attemptId, coreFor(LEARNER_A));
    assertThat(fetchedAfter.statusCode()).isEqualTo(200);
    JsonNode fetchedAfterJson = assertValidLearnerAttemptView(fetchedAfter.body());
    assertThat(fetchedAfterJson.get("status").asText()).isEqualTo("SUBMITTED");
    assertThat(fetchedAfterJson.get("responses")).hasSize(3);

    // 4h. Sentinel question attempt: SENTINEL_CORRECT_OPTION never appears in ANY response body (start/put/get/submit)
    HttpResponse<String> sStart =
        post(ctx, AttemptController.BASE_PATH, coreFor(LEARNER_A), "{\"questionVersionIds\":[\"" + SENTINEL_QV + "\"]}");
    assertThat(sStart.statusCode()).isEqualTo(201);
    assertThat(sStart.body()).doesNotContain(SENTINEL_CORRECT_OPTION.toString());
    assertValidLearnerAttemptView(sStart.body());
    String sAttemptId = JSON.readTree(sStart.body()).get("attemptId").asText();

    HttpResponse<String> sPut =
        put(ctx, AttemptController.BASE_PATH + "/" + sAttemptId + "/answers/" + SENTINEL_QV, coreFor(LEARNER_A), "{\"selectedOptionId\":\"" + SENTINEL_OPT_A + "\"}");
    assertThat(sPut.statusCode()).isEqualTo(200);
    assertThat(sPut.body()).doesNotContain(SENTINEL_CORRECT_OPTION.toString());
    assertValidLearnerAttemptView(sPut.body());

    HttpResponse<String> sGet = get(ctx, AttemptController.BASE_PATH + "/" + sAttemptId, coreFor(LEARNER_A));
    assertThat(sGet.statusCode()).isEqualTo(200);
    assertThat(sGet.body()).doesNotContain(SENTINEL_CORRECT_OPTION.toString());
    assertValidLearnerAttemptView(sGet.body());

    HttpResponse<String> sSub = post(ctx, AttemptController.BASE_PATH + "/" + sAttemptId + "/submit", coreFor(LEARNER_A), null);
    assertThat(sSub.statusCode()).isEqualTo(200);
    assertNoCorrectOptionIdBytes(sSub.body());
    assertValidLearnerResultView(sSub.body());
  }

  // ---- 5. GET /v1/internal/assessment/results ----------------------------------------------------------------------

  @Test
  @Order(5)
  void resultsReturnOnlySubsRows_contractValidAndWithoutKeysNotesOrTopics() throws Exception {
    ConfigurableApplicationContext ctx = enabled();

    // Learner A: 2 SPRING_ATTEMPT results + 1 MIGRATION_BASELINE result
    HttpResponse<String> resA = get(ctx, AssessmentResultsController.PATH, coreFor(LEARNER_A));
    assertThat(resA.statusCode()).isEqualTo(200);
    assertNoStore(resA);
    assertNoCorrectOptionIdBytes(resA.body());
    assertThat(resA.body()).doesNotContain("private-secret-note-a").doesNotContain("topic-secret-a").doesNotContain("Learner B Only Exam");

    JsonNode bodyA = JSON.readTree(resA.body());
    assertThat(bodyA.fieldNames()).toIterable().containsExactly("results");
    assertThat(forbiddenKeys(bodyA)).isEmpty();
    JsonNode listA = bodyA.get("results");
    assertThat(listA.isArray()).isTrue();
    assertThat(listA).hasSize(3);
    for (JsonNode item : listA) {
      assertValidHistoricalResultView(item);
    }

    // Learner B: ONLY Learner B's seeded MIGRATION_BASELINE result (none of Learner A's)
    HttpResponse<String> resB = get(ctx, AssessmentResultsController.PATH, coreFor(LEARNER_B));
    assertThat(resB.statusCode()).isEqualTo(200);
    assertNoStore(resB);
    assertNoCorrectOptionIdBytes(resB.body());
    assertThat(resB.body()).doesNotContain("private-secret-note-b").doesNotContain("Genel Deneme A");
    JsonNode bodyB = JSON.readTree(resB.body());
    assertThat(bodyB.get("results")).hasSize(1);
    assertThat(bodyB.get("results").get(0).get("name").asText()).isEqualTo("Learner B Only Exam");
    assertValidHistoricalResultView(bodyB.get("results").get(0));

    // Learner with no results -> empty list
    HttpResponse<String> resEmpty = get(ctx, AssessmentResultsController.PATH, coreFor(LEARNER_NO_BASELINE));
    assertThat(resEmpty.statusCode()).isEqualTo(200);
    assertThat(JSON.readTree(resEmpty.body()).get("results")).isEmpty();
  }

  // ---- 6. Datastore outage -> 503 SERVICE_UNAVAILABLE, recovers -----------------------------------------------------

  @Test
  @Order(6)
  void assessmentDatastoreOutageIs503AndRecovers() throws Exception {
    ConfigurableApplicationContext ctx = enabled();
    assertThat(get(ctx, AssessmentResultsController.PATH, coreFor(LEARNER_A)).statusCode()).isEqualTo(200);
    try {
      exec("ALTER ROLE " + ASSESSMENT_ROLE + " NOLOGIN");
      exec("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = '" + ASSESSMENT_ROLE + "'");

      HttpResponse<String> r = get(ctx, AssessmentResultsController.PATH, coreFor(LEARNER_A));
      assertThat(r.statusCode()).as(r.body()).isEqualTo(503);
      JsonNode err = JSON.readTree(r.body());
      assertThat(err.get("code").asText()).isEqualTo("SERVICE_UNAVAILABLE");
      assertThat(err.get("category").asText()).isEqualTo("UNAVAILABLE");
      assertThat(r.body()).doesNotContain("jdbc:postgresql").doesNotContain(ASSESSMENT_ROLE);
    } finally {
      exec("ALTER ROLE " + ASSESSMENT_ROLE + " LOGIN");
    }
    assertThat(get(ctx, AssessmentResultsController.PATH, coreFor(LEARNER_A)).statusCode()).isEqualTo(200);
  }

  // ---- contract & safety assertions --------------------------------------------------------------------------------

  private static JsonNode assertValidLearnerAttemptView(String raw) throws Exception {
    JsonNode node = JSON.readTree(raw);
    assertThat(forbiddenKeys(node)).isEmpty();
    assertThat(raw).doesNotContain("correctOptionId").doesNotContain("correct_option_id").doesNotContain("answerKey").doesNotContain("rubric").doesNotContain("unreleasedRationale");
    assertThat(AssessmentContract.violations(node, ASSESSMENT_SCHEMA, "#/$defs/LearnerAttemptView")).isEmpty();
    LearnerAttemptView typed = AssessmentContract.deserializeStrict(node, LearnerAttemptView.class);
    // Cross-element integrity (hasLearnerAttemptViewIntegrity)
    Map<String, Integer> posByQuestion = new HashMap<>();
    Map<String, Set<String>> optsByQuestion = new HashMap<>();
    List<LearnerAttemptQuestion> questions = typed.getQuestions();
    for (int i = 0; i < questions.size(); i++) {
      LearnerAttemptQuestion q = questions.get(i);
      assertThat(q.getPosition()).isEqualTo(i + 1L);
      String qid = q.getSnapshot().getQuestionVersionId();
      assertThat(posByQuestion.containsKey(qid)).isFalse();
      posByQuestion.put(qid, (int) q.getPosition());
      Set<String> optIds = new HashSet<>();
      q.getSnapshot().getOptions().forEach(o -> optIds.add(o.getId()));
      optsByQuestion.put(qid, optIds);
    }
    int lastPos = 0;
    for (LearnerAttemptResponse resp : typed.getResponses()) {
      Integer pos = posByQuestion.get(resp.getQuestionVersionId());
      assertThat(pos).isNotNull();
      assertThat(pos).isGreaterThan(lastPos);
      lastPos = pos;
      if (resp.getSelectedOptionId() != null) {
        assertThat(optsByQuestion.get(resp.getQuestionVersionId())).contains(resp.getSelectedOptionId());
      }
    }
    return node;
  }

  private static JsonNode assertValidLearnerResultView(String raw) throws Exception {
    JsonNode node = JSON.readTree(raw);
    assertThat(forbiddenKeys(node)).isEmpty();
    assertThat(raw).doesNotContain("correctOptionId").doesNotContain("correct_option_id").doesNotContain("answerKey").doesNotContain("rubric").doesNotContain("unreleasedRationale");
    assertThat(AssessmentContract.violations(node, ASSESSMENT_SCHEMA, "#/$defs/LearnerResultView")).isEmpty();
    LearnerResultView typed = AssessmentContract.deserializeStrict(node, LearnerResultView.class);
    // Cross-element integrity (hasLearnerResultViewIntegrity)
    List<LearnerResultSection> sections = typed.getSections();
    for (int i = 1; i < sections.size(); i++) {
      assertThat(sections.get(i - 1).getSubject().wireValue().compareTo(sections.get(i).getSubject().wireValue())).isNegative();
    }
    for (LearnerResultSection s : sections) {
      assertThat(s.getRightCount() + s.getWrongCount() + s.getBlankCount()).isGreaterThanOrEqualTo(1L);
    }
    return node;
  }

  private static void assertValidHistoricalResultView(JsonNode node) {
    assertThat(forbiddenKeys(node)).isEmpty();
    assertThat(AssessmentContract.violations(node, ASSESSMENT_SCHEMA, "#/$defs/HistoricalResultView")).isEmpty();
    HistoricalResultView typed = AssessmentContract.deserializeStrict(node, HistoricalResultView.class);
    // Cross-element integrity (hasHistoricalResultViewIntegrity)
    List<HistoricalResultSection> sections = typed.getSections();
    for (int i = 1; i < sections.size(); i++) {
      assertThat(sections.get(i - 1).getSectionKey().compareTo(sections.get(i).getSectionKey())).isNegative();
    }
    boolean isSpring = typed.getOrigin().wireValue().equals("SPRING_ATTEMPT");
    assertThat(typed.getType() == null).isEqualTo(isSpring);
    for (HistoricalResultSection s : sections) {
      assertThat(s.getMappingStatus().wireValue().equals("MAPPED")).isEqualTo(s.getCurriculumSubjectId() != null);
      assertThat(s.getMappingStatus().wireValue().equals("NOT_APPLICABLE")).isEqualTo(isSpring);
    }
  }

  private static void assertNoCorrectOptionIdBytes(String rawBody) {
    for (String keyBytes : ALL_CORRECT_OPTION_IDS) {
      assertThat(rawBody).as("correct_option_id %s must never appear in response body", keyBytes).doesNotContain(keyBytes);
    }
    assertThat(rawBody).doesNotContain("correctOptionId").doesNotContain("correct_option_id");
  }

  private static void assertNoStore(HttpResponse<?> response) {
    assertThat(response.headers().firstValue("cache-control").orElse("")).contains("no-store");
  }

  // ---- seeding & harness -------------------------------------------------------------------------------------------

  private static synchronized ConfigurableApplicationContext enabled() {
    if (enabledCtx == null) {
      Map<String, String> p = wiredProps();
      p.put(AttemptRoutesConfiguration.ENABLED_PROPERTY, "true");
      p.put(ResultsRouteConfiguration.ENABLED_PROPERTY, "true");
      enabledCtx = boot(p);
    }
    return enabledCtx;
  }

  private static void seedCatalogAndBaselines() throws Exception {
    // 1. Exam Catalog KPSS v1 + Scoring Policy
    try (ContextBoundDataSource ecat =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec("exam-catalog", DB.getJdbcUrl(), "exam_catalog", EXAM_CATALOG_ROLE, ROLE_PW, 2))) {
      ExamCatalogRepository catalog = new PostgresExamCatalogRepository(ecat.dataSource(), new OutboxStore(ecat.jdbc(), JSON));
      new ExamCatalogPublicationService(catalog, new CanonicalKpssExamSource(JSON)).importFromExamSource("w9p-it");
      new ExamScoringPolicyRegistration(catalog, new PostgresExamScoringPolicyRepository(ecat.dataSource()))
          .register(BundledScoringPolicySource.kpssV1(JSON).load());
    }

    // 2. Baseline Preparations for LEARNER_A and LEARNER_B (LEARNER_NO_BASELINE intentionally absent)
    BaselineTarget t = BaselineTarget.KPSS_V1;
    for (UUID user : List.of(LEARNER_A, LEARNER_B)) {
      UUID prepId = t.baselinePreparationId(user);
      exec(
          "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, migrated_at, migrated_from)"
              + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'migration_baseline', now(), ?)",
          prepId.toString(),
          user.toString(),
          t.examVersionId().toString(),
          t.curriculumVersionId().toString(),
          t.migratedFrom());
      exec(
          "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, origin, migrated_from, migrated_at)"
              + " VALUES (?::uuid, ?::uuid, 'migration_baseline', ?, now())",
          user.toString(),
          prepId.toString(),
          t.migratedFrom());
    }

    // 3. Assessment-owned pinned questions + grading keys (first distinct subjects from W9-E fixture + synthetic sentinel)
    JsonNode root = JSON.readTree(Files.readString(AssessmentContract.repoRoot().resolve(PINNED_FIXTURE), StandardCharsets.UTF_8));
    Set<String> seenSubjects = new HashSet<>();
    for (JsonNode q : root.get("questions")) {
      JsonNode snap = q.get("snapshot");
      String subject = snap.get("subject").asText();
      if (!seenSubjects.add(subject)) continue;
      List<UUID> optIds = new ArrayList<>();
      for (JsonNode o : snap.get("options")) optIds.add(UUID.fromString(o.get("id").asText()));
      PinnedFixture pf =
          new PinnedFixture(
              UUID.fromString(q.get("questionVersionId").asText()),
              UUID.fromString(snap.get("questionId").asText()),
              snap.get("publishSequence").asInt(),
              q.get("contentHash").asText(),
              subject,
              snap.toString(),
              optIds,
              UUID.fromString(q.get("correctOptionId").asText()));
      PINNED.add(pf);
      ALL_CORRECT_OPTION_IDS.add(pf.correctOptionId().toString());
      insertPinned(pf);
      if (PINNED.size() >= 4) break;
    }

    String sentinelHash = "c".repeat(64);
    String sentinelSnapshot =
        "{\"questionVersionId\":\"" + SENTINEL_QV + "\","
            + "\"questionId\":\"9f100000-0000-4000-8000-000000000199\","
            + "\"publishSequence\":1,"
            + "\"contentHash\":\"" + sentinelHash + "\","
            + "\"subject\":\"tarih\","
            + "\"stem\":\"Sentinel test question\","
            + "\"options\":[{\"id\":\"" + SENTINEL_OPT_A + "\",\"text\":\"Alpha\"},{\"id\":\"" + SENTINEL_OPT_B + "\",\"text\":\"Beta\"}],"
            + "\"difficulty\":\"kolay\","
            + "\"conceptIds\":[],"
            + "\"rationaleReleasePolicy\":\"NEVER\"}";
    ALL_CORRECT_OPTION_IDS.add(SENTINEL_CORRECT_OPTION.toString());
    insertPinned(
        new PinnedFixture(
            SENTINEL_QV,
            UUID.fromString("9f100000-0000-4000-8000-000000000199"),
            1,
            sentinelHash,
            "tarih",
            sentinelSnapshot,
            List.of(SENTINEL_OPT_A, SENTINEL_OPT_B),
            SENTINEL_CORRECT_OPTION));

    // 4. Historical MIGRATION_BASELINE results for LEARNER_A and LEARNER_B (incl. private note & topic rows that MUST stay hidden)
    UUID resAId = UUID.fromString("9f300000-0000-4000-8000-000000000001");
    UUID resBId = UUID.fromString("9f300000-0000-4000-8000-000000000002");
    UUID mappedSubjectId = UUID.fromString("4a1c0000-0000-4000-8000-000000000001");

    exec(
        "INSERT INTO assessment.assessment_result (id, origin, attempt_id, user_id, preparation_id, exam_version_id, result_date,"
            + " name, publisher, legacy_type, duration_min, total_questions, note, scoring_policy_id, legacy_created_at,"
            + " legacy_updated_at, source_watermark, migrated_at)"
            + " VALUES (?::uuid, 'MIGRATION_BASELINE', NULL, ?::uuid, ?::uuid, ?::uuid, ?, 'Genel Deneme A', 'Yayınevi W9P',"
            + " 'genel_deneme', 130, 120, 'private-secret-note-a', NULL, TIMESTAMPTZ '2026-06-07T08:00:00.123456Z',"
            + " TIMESTAMPTZ '2026-06-07T09:00:00.123456Z', 1, now())",
        resAId.toString(),
        LEARNER_A.toString(),
        t.baselinePreparationId(LEARNER_A).toString(),
        t.examVersionId().toString(),
        LocalDate.of(2026, 6, 7));
    exec(
        "INSERT INTO assessment.result_section (result_id, section_key, curriculum_subject_id, mapping_status, correct, wrong, blank, net)"
            + " VALUES (?::uuid, 'legacy-subj-1', ?::uuid, 'MAPPED', 20, 4, 6, 19.00)",
        resAId.toString(),
        mappedSubjectId.toString());
    exec(
        "INSERT INTO assessment.result_section (result_id, section_key, curriculum_subject_id, mapping_status, correct, wrong, blank, net)"
            + " VALUES (?::uuid, 'legacy-subj-2', NULL, 'UNMAPPED', 10, 4, 6, 9.00)",
        resAId.toString());
    exec(
        "INSERT INTO assessment.result_topic (result_id, legacy_topic_id, curriculum_topic_id, mapping_status, correct, wrong, blank)"
            + " VALUES (?::uuid, 'topic-secret-a', NULL, 'UNMAPPED', 5, 1, 0)",
        resAId.toString());

    exec(
        "INSERT INTO assessment.assessment_result (id, origin, attempt_id, user_id, preparation_id, exam_version_id, result_date,"
            + " name, publisher, legacy_type, duration_min, total_questions, note, scoring_policy_id, legacy_created_at,"
            + " legacy_updated_at, source_watermark, migrated_at)"
            + " VALUES (?::uuid, 'MIGRATION_BASELINE', NULL, ?::uuid, ?::uuid, ?::uuid, ?, 'Learner B Only Exam', NULL,"
            + " 'gy_brans', NULL, 60, 'private-secret-note-b', NULL, TIMESTAMPTZ '2026-06-08T08:00:00.000000Z',"
            + " TIMESTAMPTZ '2026-06-08T09:00:00.000000Z', 1, now())",
        resBId.toString(),
        LEARNER_B.toString(),
        t.baselinePreparationId(LEARNER_B).toString(),
        t.examVersionId().toString(),
        LocalDate.of(2026, 6, 8));
    exec(
        "INSERT INTO assessment.result_section (result_id, section_key, curriculum_subject_id, mapping_status, correct, wrong, blank, net)"
            + " VALUES (?::uuid, 'legacy-subj-b', NULL, 'UNMAPPED', 12, 0, 0, 12.00)",
        resBId.toString());
  }

  private static void insertPinned(PinnedFixture pf) {
    exec(
        "INSERT INTO assessment.pinned_question (question_version_id, question_id, publish_sequence, content_hash, subject, snapshot, pinned_at)"
            + " VALUES (?::uuid, ?::uuid, ?, ?, ?, CAST(? AS jsonb), TIMESTAMPTZ '2026-11-18T00:00:00.000000Z')",
        pf.questionVersionId().toString(),
        pf.questionId().toString(),
        pf.publishSequence(),
        pf.contentHash(),
        pf.subject(),
        pf.snapshotJson());
    exec(
        "INSERT INTO assessment.grading_key (question_version_id, content_hash, correct_option_id, pinned_at)"
            + " VALUES (?::uuid, ?, ?::uuid, TIMESTAMPTZ '2026-11-18T00:00:00.000000Z')",
        pf.questionVersionId().toString(),
        pf.contentHash(),
        pf.correctOptionId().toString());
  }

  private static Map<String, String> baseProps() {
    Map<String, String> p = new LinkedHashMap<>();
    p.put("spring.datasource.url", DB.getJdbcUrl());
    p.put("spring.datasource.username", DB.getUsername());
    p.put("spring.datasource.password", DB.getPassword());
    p.put("kpss.platform.environment", "test");
    p.put("kpss.platform.auth.jwks-uri", "https://kpss-os.test/.well-known/jwks.json");
    p.put("kpss.platform.auth.issuer", JwksTestFixture.ISSUER);
    p.put("kpss.platform.auth.audience", JwksTestFixture.AUDIENCE);
    p.put(
        "kpss.platform.workload.caller-registry-json",
        "{\"core\":\"" + CORE_CREDENTIAL + "\",\"read-api\":\"" + READ_API_CREDENTIAL + "\",\"content-api\":\"" + CONTENT_API_CREDENTIAL + "\"}");
    p.put("kpss.platform.workload.legacy-secret", LEGACY_SECRET);
    return p;
  }

  private static Map<String, String> wiredProps() {
    Map<String, String> p = baseProps();
    p.put("kpss.platform.assessment.datasource.jdbc-url", DB.getJdbcUrl());
    p.put("kpss.platform.assessment.datasource.username", ASSESSMENT_ROLE);
    p.put("kpss.platform.assessment.datasource.password", ROLE_PW);
    p.put("kpss.platform.assessment.grading-datasource.jdbc-url", DB.getJdbcUrl());
    p.put("kpss.platform.assessment.grading-datasource.username", GRADER_ROLE);
    p.put("kpss.platform.assessment.grading-datasource.password", ROLE_PW);
    p.put("kpss.platform.preparation.datasource.jdbc-url", DB.getJdbcUrl());
    p.put("kpss.platform.preparation.datasource.username", PREPARATION_ROLE);
    p.put("kpss.platform.preparation.datasource.password", ROLE_PW);
    p.put("kpss.platform.examcatalog.datasource.jdbc-url", DB.getJdbcUrl());
    p.put("kpss.platform.examcatalog.datasource.username", EXAM_CATALOG_ROLE);
    p.put("kpss.platform.examcatalog.datasource.password", ROLE_PW);
    return p;
  }

  private static ConfigurableApplicationContext boot(Map<String, String> props) {
    List<String> args = new ArrayList<>();
    args.add("--server.port=0");
    props.forEach((k, v) -> args.add("--" + k + "=" + v));
    return new SpringApplicationBuilder(PlatformApplication.class, ItBeans.class).run(args.toArray(String[]::new));
  }

  private static Map<String, String> workload(String caller, String credential) {
    Map<String, String> h = new LinkedHashMap<>();
    if (caller != null) h.put("x-service-caller", caller);
    if (credential != null) h.put("x-service-auth", credential);
    return h;
  }

  private static Map<String, String> withBearer(Map<String, String> base, String token) {
    Map<String, String> h = new LinkedHashMap<>(base);
    h.put("authorization", "Bearer " + token);
    return h;
  }

  private static Map<String, String> coreFor(UUID user) {
    return withBearer(workload("core", CORE_CREDENTIAL), JWKS.validToken(user));
  }

  private static HttpResponse<String> get(ConfigurableApplicationContext ctx, String path, Map<String, String> headers) throws Exception {
    return send(ctx, "GET", path, headers, null);
  }

  private static HttpResponse<String> post(ConfigurableApplicationContext ctx, String path, Map<String, String> headers, String body) throws Exception {
    return send(ctx, "POST", path, headers, body);
  }

  private static HttpResponse<String> put(ConfigurableApplicationContext ctx, String path, Map<String, String> headers, String body) throws Exception {
    return send(ctx, "PUT", path, headers, body);
  }

  private static HttpResponse<String> send(
      ConfigurableApplicationContext ctx, String method, String path, Map<String, String> headers, String body) throws Exception {
    String port = ctx.getEnvironment().getProperty("local.server.port");
    HttpRequest.BodyPublisher pub = body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8);
    HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).timeout(Duration.ofSeconds(30)).method(method, pub);
    if (body != null) b.header("content-type", "application/json");
    headers.forEach(b::header);
    return HTTP.send(b.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
  }

  private static void exec(String sql, Object... params) {
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        PreparedStatement ps = c.prepareStatement(sql)) {
      for (int i = 0; i < params.length; i++) ps.setObject(i + 1, params[i]);
      ps.execute();
    } catch (Exception e) {
      throw new IllegalStateException("SQL failed: " + sql, e);
    }
  }

  private static long count(String sql, Object... params) {
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        PreparedStatement ps = c.prepareStatement(sql)) {
      for (int i = 0; i < params.length; i++) ps.setObject(i + 1, params[i]);
      try (ResultSet rs = ps.executeQuery()) {
        rs.next();
        return rs.getLong(1);
      }
    } catch (Exception e) {
      throw new IllegalStateException("Count SQL failed: " + sql, e);
    }
  }

  private static List<String> forbiddenKeys(JsonNode node) {
    List<String> hits = new ArrayList<>();
    walkForbidden(node, "$", hits);
    return hits;
  }

  private static void walkForbidden(JsonNode node, String where, List<String> hits) {
    if (node.isObject()) {
      for (Iterator<Map.Entry<String, JsonNode>> it = node.fields(); it.hasNext(); ) {
        Map.Entry<String, JsonNode> e = it.next();
        if (FORBIDDEN_KEY.matcher(e.getKey()).matches()) hits.add(where + "." + e.getKey());
        walkForbidden(e.getValue(), where + "." + e.getKey(), hits);
      }
    } else if (node.isArray()) {
      for (int i = 0; i < node.size(); i++) walkForbidden(node.get(i), where + "[" + i + "]", hits);
    }
  }

  private record PinnedFixture(
      UUID questionVersionId,
      UUID questionId,
      int publishSequence,
      String contentHash,
      String subject,
      String snapshotJson,
      List<UUID> optionIds,
      UUID correctOptionId) {}

  @TestConfiguration
  static class ItBeans {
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

  /**
   * Strict W9-C contract validator (strict Jackson into generated types + structural Draft 2020-12 walk over {@code
   * contracts/schema/**}, including {@code multipleOf} for {@code net}).
   */
  private static final class AssessmentContract {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final ObjectMapper STRICT =
        new ObjectMapper()
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
            .registerModule(wireEnums());
    private static final String ID_PREFIX = "https://contracts.kpss-os.dev/schema/";
    private static final Set<String> ANNOTATIONS =
        Set.of("$schema", "$id", "$defs", "$comment", "title", "description", "tsType", "examples", "default", "deprecated", "readOnly", "writeOnly");
    private static final Map<String, JsonNode> CACHE = new HashMap<>();

    static Path repoRoot() {
      Path dir = Path.of("").toAbsolutePath();
      while (dir != null && !Files.isDirectory(dir.resolve("contracts/schema/shared"))) dir = dir.getParent();
      assertThat(dir).as("located repo root").isNotNull();
      return dir;
    }

    static synchronized JsonNode schema(String relative) {
      return CACHE.computeIfAbsent(
          relative,
          r -> {
            try {
              return MAPPER.readTree(Files.readString(repoRoot().resolve(r), StandardCharsets.UTF_8));
            } catch (IOException e) {
              throw new UncheckedIOException(e);
            }
          });
    }

    static <T> T deserializeStrict(JsonNode value, Class<T> type) {
      try {
        return STRICT.treeToValue(value, type);
      } catch (IOException e) {
        throw new AssertionError("does not deserialize strictly into " + type.getSimpleName() + ": " + e.getMessage(), e);
      }
    }

    static List<String> violations(JsonNode instance, String schemaFile, String fragment) {
      List<String> out = new ArrayList<>();
      validate(instance, pointer(schema(schemaFile), fragment.startsWith("#") ? fragment.substring(1) : fragment), schemaFile, "$", out);
      return out;
    }

    private static void validate(JsonNode value, JsonNode schema, String file, String path, List<String> out) {
      if (schema.isBoolean()) {
        if (!schema.asBoolean()) out.add(path + ": schema false");
        return;
      }
      for (Iterator<String> it = schema.fieldNames(); it.hasNext(); ) {
        String keyword = it.next();
        JsonNode arg = schema.get(keyword);
        if (ANNOTATIONS.contains(keyword) || keyword.startsWith("x-")) continue;
        switch (keyword) {
          case "$ref" -> {
            String[] target = resolve(file, arg.asText());
            validate(value, pointer(schema(target[0]), target[1]), target[0], path, out);
          }
          case "allOf" -> arg.forEach(sub -> validate(value, sub, file, path, out));
          case "anyOf", "oneOf" -> {
            int matched = 0;
            for (JsonNode sub : arg) {
              List<String> local = new ArrayList<>();
              validate(value, sub, file, path, local);
              if (local.isEmpty()) matched++;
            }
            if (keyword.equals("anyOf") ? matched == 0 : matched != 1) out.add(path + ": " + keyword + " matched " + matched);
          }
          case "not" -> {
            List<String> local = new ArrayList<>();
            validate(value, arg, file, path, local);
            if (local.isEmpty()) out.add(path + ": not");
          }
          case "if" -> {
            List<String> local = new ArrayList<>();
            validate(value, arg, file, path, local);
            JsonNode branch = local.isEmpty() ? schema.get("then") : schema.get("else");
            if (branch != null) validate(value, branch, file, path, out);
          }
          case "then", "else" -> {}
          case "type" -> {
            boolean ok = false;
            for (JsonNode t : arg.isArray() ? arg : MAPPER.createArrayNode().add(arg)) ok |= hasType(value, t.asText());
            if (!ok) out.add(path + ": type " + arg + " but was " + value.getNodeType());
          }
          case "const" -> {
            if (!equalJson(value, arg)) out.add(path + ": const " + arg);
          }
          case "enum" -> {
            boolean ok = false;
            for (JsonNode option : arg) ok |= equalJson(value, option);
            if (!ok) out.add(path + ": not in enum " + arg);
          }
          case "pattern" -> {
            if (value.isTextual() && !Pattern.compile(arg.asText()).matcher(value.asText()).find()) out.add(path + ": pattern " + arg.asText());
          }
          case "format" -> {
            if (value.isTextual()) checkFormat(arg.asText(), value.asText(), path, out);
          }
          case "minLength" -> {
            if (value.isTextual() && value.asText().codePointCount(0, value.asText().length()) < arg.asInt()) out.add(path + ": minLength " + arg);
          }
          case "maxLength" -> {
            if (value.isTextual() && value.asText().codePointCount(0, value.asText().length()) > arg.asInt()) out.add(path + ": maxLength " + arg);
          }
          case "minimum" -> {
            if (value.isNumber() && value.decimalValue().compareTo(arg.decimalValue()) < 0) out.add(path + ": minimum " + arg);
          }
          case "maximum" -> {
            if (value.isNumber() && value.decimalValue().compareTo(arg.decimalValue()) > 0) out.add(path + ": maximum " + arg);
          }
          case "multipleOf" -> {
            if (value.isNumber() && value.decimalValue().remainder(arg.decimalValue()).compareTo(BigDecimal.ZERO) != 0) {
              out.add(path + ": multipleOf " + arg);
            }
          }
          case "required" -> {
            if (value.isObject()) {
              arg.forEach(r -> {
                if (!value.has(r.asText())) out.add(path + ": missing required " + r.asText());
              });
            }
          }
          case "properties" -> {
            if (value.isObject()) {
              arg.fieldNames().forEachRemaining(name -> {
                if (value.has(name)) validate(value.get(name), arg.get(name), file, path + "." + name, out);
              });
            }
          }
          case "additionalProperties" -> {
            if (value.isObject()) {
              JsonNode declared = schema.get("properties");
              value.fieldNames().forEachRemaining(name -> {
                if (declared == null || !declared.has(name)) validate(value.get(name), arg, file, path + "." + name, out);
              });
            }
          }
          case "items" -> {
            if (value.isArray()) for (int i = 0; i < value.size(); i++) validate(value.get(i), arg, file, path + "[" + i + "]", out);
          }
          case "minItems" -> {
            if (value.isArray() && value.size() < arg.asInt()) out.add(path + ": minItems " + arg);
          }
          case "maxItems" -> {
            if (value.isArray() && value.size() > arg.asInt()) out.add(path + ": maxItems " + arg);
          }
          case "uniqueItems" -> {
            if (value.isArray() && arg.asBoolean()) {
              Set<JsonNode> seen = new HashSet<>();
              value.forEach(item -> {
                if (!seen.add(item)) out.add(path + ": duplicate item");
              });
            }
          }
          default -> throw new AssertionError("unsupported JSON Schema keyword '" + keyword + "' in " + file + " at " + path);
        }
      }
    }

    private static void checkFormat(String format, String text, String path, List<String> out) {
      switch (format) {
        case "date-time" -> {
          try {
            OffsetDateTime.parse(text);
          } catch (RuntimeException e) {
            out.add(path + ": not a date-time");
          }
        }
        case "date" -> {
          try {
            LocalDate.parse(text);
          } catch (RuntimeException e) {
            out.add(path + ": not a date");
          }
        }
        case "uuid" -> {
          try {
            UUID.fromString(text);
          } catch (RuntimeException e) {
            out.add(path + ": not a uuid");
          }
        }
        default -> {}
      }
    }

    private static boolean hasType(JsonNode value, String type) {
      return switch (type) {
        case "string" -> value.isTextual();
        case "integer" -> value.isIntegralNumber() || (value.isNumber() && value.decimalValue().stripTrailingZeros().scale() <= 0);
        case "number" -> value.isNumber();
        case "boolean" -> value.isBoolean();
        case "null" -> value.isNull();
        case "object" -> value.isObject();
        case "array" -> value.isArray();
        default -> throw new AssertionError("unknown JSON Schema type " + type);
      };
    }

    private static boolean equalJson(JsonNode a, JsonNode b) {
      if (a.isNumber() && b.isNumber()) return a.decimalValue().compareTo(b.decimalValue()) == 0;
      return a.equals(b);
    }

    private static String[] resolve(String currentFile, String ref) {
      int hash = ref.indexOf('#');
      String base = hash < 0 ? ref : ref.substring(0, hash);
      String fragment = hash < 0 ? "" : ref.substring(hash + 1);
      String file;
      if (base.isEmpty()) {
        file = currentFile;
      } else if (base.startsWith(ID_PREFIX)) {
        file = "contracts/schema/" + base.substring(ID_PREFIX.length());
      } else {
        throw new AssertionError("unsupported $ref base " + base + " in " + currentFile);
      }
      return new String[] {file, fragment};
    }

    private static JsonNode pointer(JsonNode doc, String fragment) {
      JsonNode node = fragment.isEmpty() ? doc : doc.at(fragment);
      if (node == null || node.isMissingNode()) throw new AssertionError("unresolvable $ref fragment " + fragment);
      return node;
    }

    private static SimpleModule wireEnums() {
      SimpleModule module = new SimpleModule("w9p-wire-enums");
      module.setDeserializerModifier(
          new BeanDeserializerModifier() {
            @Override
            public JsonDeserializer<?> modifyEnumDeserializer(
                DeserializationConfig config, JavaType type, BeanDescription beanDesc, JsonDeserializer<?> deserializer) {
              Class<?> raw = type.getRawClass();
              try {
                Method fromWire = raw.getMethod("fromWire", String.class);
                if (!Modifier.isStatic(fromWire.getModifiers())) return deserializer;
                return new JsonDeserializer<Object>() {
                  @Override
                  public Object deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
                    String wire = p.getValueAsString();
                    try {
                      return fromWire.invoke(null, wire);
                    } catch (ReflectiveOperationException e) {
                      throw new IOException("unknown " + raw.getSimpleName() + " wire value " + wire, e);
                    }
                  }
                };
              } catch (NoSuchMethodException notWireEnum) {
                return deserializer;
              }
            }
          });
      return module;
    }
  }
}
