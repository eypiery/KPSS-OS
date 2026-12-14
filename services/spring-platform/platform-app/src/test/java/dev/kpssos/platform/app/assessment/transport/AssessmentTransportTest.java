package dev.kpssos.platform.app.assessment.transport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.application.AttemptModel.AttemptResult;
import dev.kpssos.platform.assessment.application.AttemptModel.GradingKey;
import dev.kpssos.platform.assessment.application.AttemptModel.PinnedQuestion;
import dev.kpssos.platform.assessment.application.AttemptModel.StoredAttempt;
import dev.kpssos.platform.assessment.application.AttemptPreparationPort;
import dev.kpssos.platform.assessment.application.AttemptPreparationPort.PreparationPin;
import dev.kpssos.platform.assessment.application.AttemptRefusal;
import dev.kpssos.platform.assessment.application.AttemptRefusedException;
import dev.kpssos.platform.assessment.application.AttemptService;
import dev.kpssos.platform.assessment.application.AttemptStores.AttemptStore;
import dev.kpssos.platform.assessment.application.AttemptStores.GradingKeySource;
import dev.kpssos.platform.assessment.application.AttemptStores.PinnedQuestionCatalog;
import dev.kpssos.platform.assessment.application.AttemptStores.ResultRow;
import dev.kpssos.platform.assessment.application.AttemptStores.StoredResult;
import dev.kpssos.platform.assessment.application.AttemptStores.Transactions;
import dev.kpssos.platform.assessment.application.ScoringPolicyPort;
import dev.kpssos.platform.assessment.application.ScoringPolicyPort.ScoringPolicyPin;
import dev.kpssos.platform.assessment.domain.attempt.Attempt;
import dev.kpssos.platform.assessment.domain.grading.SectionTally;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.auth.AuthenticationFilter;
import dev.kpssos.platform.foundation.auth.JwksUserVerifier;
import dev.kpssos.platform.foundation.auth.ServiceAuthPolicy;
import dev.kpssos.platform.foundation.auth.WorkloadAuthenticator;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.error.PlatformExceptionHandler;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/**
 * Hermetic MVC transport tests for W9-P ({@link AttemptController} and {@link AssessmentResultsController}), exercised
 * through the real {@link AuthenticationFilter}, {@link JwksUserVerifier}, {@link WorkloadAuthenticator}, {@link
 * Authorization} and {@link PlatformExceptionHandler} with an in-memory {@link AttemptService}.
 *
 * <p>Every credential is an obviously synthetic test string; no external service or database is used.
 */
class AssessmentTransportTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final JwksTestFixture JWKS = new JwksTestFixture();

  private static final UUID USER = UUID.fromString("00000000-0000-4000-8000-00000009f001");
  private static final UUID OTHER_USER = UUID.fromString("00000000-0000-4000-8000-00000009f002");
  private static final UUID NO_BASELINE_USER = UUID.fromString("00000000-0000-4000-8000-00000009f003");

  private static final UUID PREP = UUID.fromString("00000000-0000-4000-8000-00000009f010");
  private static final UUID EXAM_VERSION = UUID.fromString("00000000-0000-4000-8000-00000009f020");
  private static final UUID POLICY_ID = UUID.fromString("00000000-0000-4000-8000-00000009f030");
  private static final String POLICY_HASH = "a".repeat(64);

  private static final UUID Q1 = UUID.fromString("00000000-0000-4000-8000-00000009f101");
  private static final UUID Q1_OPT_A = UUID.fromString("00000000-0000-4000-8000-00000009f201");
  private static final UUID Q1_OPT_B = UUID.fromString("00000000-0000-4000-8000-00000009f202");
  private static final UUID SENTINEL_KEY = UUID.fromString("00000000-0000-4000-8000-99999999f999");

  private static final String CORE_CREDENTIAL = "synthetic-w9p-core-credential";
  private static final String READ_API_CREDENTIAL = "synthetic-w9p-read-api-credential";
  private static final String LEGACY_SECRET = "synthetic-w9p-legacy-secret";
  private static final String REGISTRY =
      "{\"core\":\"" + CORE_CREDENTIAL + "\",\"read-api\":\"" + READ_API_CREDENTIAL + "\"}";

  private static MockMvc mvc(ServiceAuthPolicy policy, AttemptService service, AssessmentResultsReader reader) {
    FoundationProperties.Auth auth =
        new FoundationProperties.Auth("https://kpss-os.test/jwks.json", JwksTestFixture.ISSUER, JwksTestFixture.AUDIENCE, null, 60);
    FoundationProperties props =
        new FoundationProperties("kpss-spring-platform", "0.1.0", "test", "api", "platform", null, null, null, null, null, null, null, null);
    AuthenticationFilter filter = new AuthenticationFilter(new JwksUserVerifier(JWKS.jwkSource(), auth), new WorkloadAuthenticator(policy));
    AttemptController attemptController = new AttemptController(new Authorization(), new JwksUserVerifier(JWKS.jwkSource(), auth), service, new AttemptWireMapper(JSON));
    AssessmentResultsController resultsController = new AssessmentResultsController(new Authorization(), new JwksUserVerifier(JWKS.jwkSource(), auth), reader);
    return MockMvcBuilders.standaloneSetup(attemptController, resultsController)
        .setControllerAdvice(new PlatformExceptionHandler(new StructuredLogger(props, JSON)))
        .addFilters(filter)
        .build();
  }

  private static ServiceAuthPolicy stage1() {
    return ServiceAuthPolicy.from(new FoundationProperties.Workload(REGISTRY, null), "KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON");
  }

  private static ServiceAuthPolicy stage0() {
    return ServiceAuthPolicy.from(new FoundationProperties.Workload(null, LEGACY_SECRET), "KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON");
  }

  private static MockHttpServletRequestBuilder asCoreFor(MockHttpServletRequestBuilder request, UUID user) {
    return request
        .header("x-service-caller", "core")
        .header("x-service-auth", CORE_CREDENTIAL)
        .header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.validToken(user));
  }

  private static MockHttpServletResponse call(MockMvc mvc, MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request).andReturn().getResponse();
  }

  private static JsonNode json(MockHttpServletResponse r) throws Exception {
    return JSON.readTree(r.getContentAsString());
  }

  // ---- off-by-default annotations -----------------------------------------------------------------------------------

  @Test
  void controllersAndConfigurationsAreOffByDefault() {
    var attemptSwitch = AttemptController.class.getAnnotation(ConditionalOnBooleanProperty.class);
    assertThat(attemptSwitch).isNotNull();
    assertThat(attemptSwitch.name()).containsExactly(AttemptRoutesConfiguration.ENABLED_PROPERTY);
    assertThat(attemptSwitch.havingValue()).isTrue();
    assertThat(attemptSwitch.matchIfMissing()).isFalse();

    var resultsSwitch = AssessmentResultsController.class.getAnnotation(ConditionalOnBooleanProperty.class);
    assertThat(resultsSwitch).isNotNull();
    assertThat(resultsSwitch.name()).containsExactly(ResultsRouteConfiguration.ENABLED_PROPERTY);
    assertThat(resultsSwitch.havingValue()).isTrue();
    assertThat(resultsSwitch.matchIfMissing()).isFalse();
  }

  // ---- T9 caller policy & ordering (authorize -> JWT -> parse) ------------------------------------------------------

  @Test
  void nonCoreIs403AndMissingOrBadJwtIs401BeforeInputParsing() throws Exception {
    InMemoryAttemptFixture fixture = new InMemoryAttemptFixture();
    MockMvc mvc = mvc(stage1(), fixture.service, fixture.resultsReader);

    List<Supplier<MockHttpServletRequestBuilder>> endpointsWithBadInput =
        List.of(
            () -> post(AttemptController.BASE_PATH).contentType(MediaType.APPLICATION_JSON).content("not-json"),
            () ->
                put(AttemptController.BASE_PATH + "/NOT-UUID/answers/NOT-UUID")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{}"),
            () -> post(AttemptController.BASE_PATH + "/NOT-UUID/submit"),
            () -> get(AttemptController.BASE_PATH + "/NOT-UUID"),
            () -> get(AssessmentResultsController.PATH + "?userId=" + USER));

    // Any non-core workload or end-user-only bearer -> 403 before JWT or parsing
    for (Supplier<MockHttpServletRequestBuilder> base : endpointsWithBadInput) {
      assertThat(call(mvc, base.get()).getStatus()).isEqualTo(403);
      assertThat(call(mvc, base.get().header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.validToken(USER))).getStatus())
          .isEqualTo(403);
      assertThat(
              call(
                      mvc,
                      base.get()
                          .header("x-service-caller", "read-api")
                          .header("x-service-auth", READ_API_CREDENTIAL)
                          .header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.validToken(USER)))
                  .getStatus())
          .isEqualTo(403);
      assertThat(
              call(
                      mvc,
                      base.get()
                          .header("x-service-caller", "core")
                          .header("x-service-auth", "wrong-secret")
                          .header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.validToken(USER)))
                  .getStatus())
          .isEqualTo(403);
    }

    // Core without JWT or with invalid JWT -> 401 before parsing
    for (Supplier<MockHttpServletRequestBuilder> base : endpointsWithBadInput) {
      assertThat(
              call(mvc, base.get().header("x-service-caller", "core").header("x-service-auth", CORE_CREDENTIAL))
                  .getStatus())
          .isEqualTo(401);
      assertThat(
              call(
                      mvc,
                      base.get()
                          .header("x-service-caller", "core")
                          .header("x-service-auth", CORE_CREDENTIAL)
                          .header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.forgedSignatureToken(USER)))
                  .getStatus())
          .isEqualTo(401);
    }

    // Stage-0 universal secret principal -> 403
    MockMvc stage0Mvc = mvc(stage0(), fixture.service, fixture.resultsReader);
    assertThat(
            call(
                    stage0Mvc,
                    get(AssessmentResultsController.PATH)
                        .header("x-service-caller", "core")
                        .header("x-service-auth", LEGACY_SECRET)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.validToken(USER)))
                .getStatus())
        .isEqualTo(403);
  }

  // ---- closed input validation --------------------------------------------------------------------------------------

  @Test
  void closedRequestBodiesAndLowercaseUuidsAreStrictlyValidated() throws Exception {
    InMemoryAttemptFixture fixture = new InMemoryAttemptFixture();
    MockMvc mvc = mvc(stage1(), fixture.service, fixture.resultsReader);

    for (String badStartBody :
        List.of(
            "",
            "{}",
            "{\"questionVersionIds\":[]}",
            "{\"questionVersionIds\":[\"" + Q1.toString().toUpperCase() + "\"]}",
            "{\"questionVersionIds\":[\"" + Q1 + "\",\"" + Q1 + "\"]}",
            "{\"questionVersionIds\":[\"" + Q1 + "\"],\"userId\":\"" + USER + "\"}",
            "{\"questionVersionIds\":[\"" + Q1 + "\"],\"preparationId\":\"" + PREP + "\"}")) {
      MockHttpServletResponse r =
          call(mvc, asCoreFor(post(AttemptController.BASE_PATH).contentType(MediaType.APPLICATION_JSON).content(badStartBody), USER));
      assertThat(r.getStatus()).as(badStartBody).isEqualTo(400);
    }

    UUID attemptId = UUID.randomUUID();
    for (String badAnswerBody :
        List.of("{}", "{\"selectedOptionId\":2}", "{\"selectedOptionId\":null,\"questionVersionId\":\"" + Q1 + "\"}", "{\"selectedOptionId\":\"" + Q1_OPT_A.toString().toUpperCase() + "\"}")) {
      MockHttpServletResponse r =
          call(
              mvc,
              asCoreFor(
                  put(AttemptController.BASE_PATH + "/" + attemptId + "/answers/" + Q1)
                      .contentType(MediaType.APPLICATION_JSON)
                      .content(badAnswerBody),
                  USER));
      assertThat(r.getStatus()).as(badAnswerBody).isEqualTo(400);
    }

    // Selector-shaped query or body on GET / submit / results -> 400
    assertThat(call(mvc, asCoreFor(get(AttemptController.BASE_PATH + "/" + attemptId + "?userId=" + OTHER_USER), USER)).getStatus()).isEqualTo(400);
    assertThat(call(mvc, asCoreFor(post(AttemptController.BASE_PATH + "/" + attemptId + "/submit").contentType(MediaType.APPLICATION_JSON).content("{\"userId\":\"" + OTHER_USER + "\"}"), USER)).getStatus()).isEqualTo(400);
    assertThat(call(mvc, asCoreFor(get(AssessmentResultsController.PATH + "?userId=" + OTHER_USER), USER)).getStatus()).isEqualTo(400);
  }

  // ---- lifecycle, 409 after submit, cross-user 404, no-store, learner safety, refusal codes -------------------------

  @Test
  void lifecycleReAnswerSubmitConflictCrossUserAndResultsWorkEndToEnd() throws Exception {
    InMemoryAttemptFixture fixture = new InMemoryAttemptFixture();
    MockMvc mvc = mvc(stage1(), fixture.service, fixture.resultsReader);

    // No baseline -> 404 PREPARATION_NOT_ESTABLISHED
    MockHttpServletResponse noPrep =
        call(
            mvc,
            asCoreFor(
                post(AttemptController.BASE_PATH)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"questionVersionIds\":[\"" + Q1 + "\"]}"),
                NO_BASELINE_USER));
    assertThat(noPrep.getStatus()).isEqualTo(404);
    assertThat(json(noPrep).get("code").asText()).isEqualTo("PREPARATION_NOT_ESTABLISHED");

    // Start
    MockHttpServletResponse started =
        call(
            mvc,
            asCoreFor(
                post(AttemptController.BASE_PATH)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"questionVersionIds\":[\"" + Q1 + "\"]}"),
                USER));
    assertThat(started.getStatus()).isEqualTo(201);
    assertThat(started.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store");
    JsonNode startJson = json(started);
    String attemptId = startJson.get("attemptId").asText();
    assertThat(startJson.get("status").asText()).isEqualTo("STARTED");
    assertThat(startJson.get("responses")).isEmpty();
    assertThat(AssessmentLearnerSafety.forbiddenKeys(startJson)).isEmpty();
    assertThat(started.getContentAsString()).doesNotContain(SENTINEL_KEY.toString());

    // Record answer -> replace answer -> blank (null) -> select option A
    MockHttpServletResponse ans1 =
        call(
            mvc,
            asCoreFor(
                put(AttemptController.BASE_PATH + "/" + attemptId + "/answers/" + Q1)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"selectedOptionId\":\"" + Q1_OPT_B + "\"}"),
                USER));
    assertThat(ans1.getStatus()).isEqualTo(200);
    assertThat(json(ans1).get("responses").get(0).get("selectedOptionId").asText()).isEqualTo(Q1_OPT_B.toString());

    MockHttpServletResponse ansBlank =
        call(
            mvc,
            asCoreFor(
                put(AttemptController.BASE_PATH + "/" + attemptId + "/answers/" + Q1)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"selectedOptionId\":null}"),
                USER));
    assertThat(ansBlank.getStatus()).isEqualTo(200);
    assertThat(json(ansBlank).get("responses").get(0).get("selectedOptionId").isNull()).isTrue();

    MockHttpServletResponse ans2 =
        call(
            mvc,
            asCoreFor(
                put(AttemptController.BASE_PATH + "/" + attemptId + "/answers/" + Q1)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"selectedOptionId\":\"" + Q1_OPT_A + "\"}"),
                USER));
    assertThat(ans2.getStatus()).isEqualTo(200);
    assertThat(json(ans2).get("responses").get(0).get("selectedOptionId").asText()).isEqualTo(Q1_OPT_A.toString());

    // Cross-user -> 404
    assertThat(call(mvc, asCoreFor(get(AttemptController.BASE_PATH + "/" + attemptId), OTHER_USER)).getStatus()).isEqualTo(404);
    assertThat(
            call(
                    mvc,
                    asCoreFor(
                        put(AttemptController.BASE_PATH + "/" + attemptId + "/answers/" + Q1)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"selectedOptionId\":null}"),
                        OTHER_USER))
                .getStatus())
        .isEqualTo(404);
    assertThat(call(mvc, asCoreFor(post(AttemptController.BASE_PATH + "/" + attemptId + "/submit"), OTHER_USER)).getStatus()).isEqualTo(404);

    // Submit -> 200 LearnerResultView
    MockHttpServletResponse submitted = call(mvc, asCoreFor(post(AttemptController.BASE_PATH + "/" + attemptId + "/submit"), USER));
    assertThat(submitted.getStatus()).isEqualTo(200);
    assertThat(submitted.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store");
    JsonNode resultJson = json(submitted);
    assertThat(resultJson.get("attemptId").asText()).isEqualTo(attemptId);
    assertThat(resultJson.get("sections").get(0).get("subject").asText()).isEqualTo("tarih");
    assertThat(resultJson.get("sections").get(0).get("rightCount").asInt()).isEqualTo(1);
    assertThat(AssessmentLearnerSafety.forbiddenKeys(resultJson)).isEmpty();
    assertThat(submitted.getContentAsString()).doesNotContain(SENTINEL_KEY.toString()).doesNotContain(Q1_OPT_A.toString());

    // Answer after submit -> 409 ATTEMPT_ALREADY_SUBMITTED
    MockHttpServletResponse afterSubmit =
        call(
            mvc,
            asCoreFor(
                put(AttemptController.BASE_PATH + "/" + attemptId + "/answers/" + Q1)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"selectedOptionId\":\"" + Q1_OPT_B + "\"}"),
                USER));
    assertThat(afterSubmit.getStatus()).isEqualTo(409);
    assertThat(json(afterSubmit).get("code").asText()).isEqualTo("ATTEMPT_ALREADY_SUBMITTED");

    // GET results returns only sub's rows
    MockHttpServletResponse userResults = call(mvc, asCoreFor(get(AssessmentResultsController.PATH), USER));
    assertThat(userResults.getStatus()).isEqualTo(200);
    assertThat(userResults.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store");
    assertThat(json(userResults).get("results")).hasSize(1);
    assertThat(AssessmentLearnerSafety.forbiddenKeys(json(userResults))).isEmpty();

    MockHttpServletResponse otherResults = call(mvc, asCoreFor(get(AssessmentResultsController.PATH), OTHER_USER));
    assertThat(otherResults.getStatus()).isEqualTo(200);
    assertThat(json(otherResults).get("results")).isEmpty();
  }

  @Test
  void learnerSafetyAndRefusalMappingsFailClosed() {
    Map<String, Object> unsafe = new LinkedHashMap<>();
    unsafe.put("nested", List.of(Map.of("correctOptionId", "leak")));
    assertThatThrownBy(() -> AssessmentLearnerSafety.requireLearnerSafe(unsafe))
        .isInstanceOfSatisfying(
            PlatformException.class,
            e -> {
              assertThat(e.category()).isEqualTo(ErrorCategory.INTERNAL);
              assertThat(e.code()).isEqualTo(AssessmentLearnerSafety.UNSAFE_PAYLOAD_CODE);
            });

    assertThat(AttemptWireMapper.mapRefusal(new AttemptRefusedException(AttemptRefusal.ATTEMPT_ALREADY_SUBMITTED)).category())
        .isEqualTo(ErrorCategory.CONFLICT);
    assertThat(AttemptWireMapper.mapRefusal(new AttemptRefusedException(AttemptRefusal.PREPARATION_NOT_ESTABLISHED)).category())
        .isEqualTo(ErrorCategory.NOT_FOUND);
    assertThat(AttemptWireMapper.mapRefusal(new AttemptRefusedException(AttemptRefusal.NOT_FOUND)).category())
        .isEqualTo(ErrorCategory.NOT_FOUND);
    assertThat(AttemptWireMapper.mapRefusal(new AttemptRefusedException(AttemptRefusal.QUESTION_NOT_PINNED)).category())
        .isEqualTo(ErrorCategory.CONFLICT);
    assertThat(AttemptWireMapper.mapRefusal(new AttemptRefusedException(AttemptRefusal.GRADING_KEY_UNAVAILABLE)).category())
        .isEqualTo(ErrorCategory.UNAVAILABLE);
  }

  private static final class InMemoryAttemptFixture {
    private final Map<UUID, StoredAttempt> attempts = new HashMap<>();
    private final Map<UUID, StoredResult> resultsByAttempt = new HashMap<>();
    private final Map<UUID, List<Map<String, Object>>> resultsByUser = new HashMap<>();
    private final AtomicInteger ids = new AtomicInteger(1);

    private final PinnedQuestion q1 =
        new PinnedQuestion(
            Q1,
            "b".repeat(64),
            "tarih",
            "{\"questionVersionId\":\"" + Q1 + "\","
                + "\"questionId\":\"00000000-0000-4000-8000-00000009f901\","
                + "\"publishSequence\":1,"
                + "\"contentHash\":\"" + "b".repeat(64) + "\","
                + "\"subject\":\"tarih\","
                + "\"stem\":\"Synthetic stem\","
                + "\"options\":[{\"id\":\"" + Q1_OPT_A + "\",\"text\":\"A\"},{\"id\":\"" + Q1_OPT_B + "\",\"text\":\"B\"}],"
                + "\"difficulty\":null,"
                + "\"conceptIds\":[],"
                + "\"rationaleReleasePolicy\":\"NEVER\"}",
            List.of(Q1_OPT_A, Q1_OPT_B));

    final AttemptService service;
    final AssessmentResultsReader resultsReader;

    InMemoryAttemptFixture() {
      AttemptPreparationPort preparations =
          userId -> userId.equals(NO_BASELINE_USER) ? Optional.empty() : Optional.of(new PreparationPin(PREP, EXAM_VERSION));
      ScoringPolicyPort policies =
          examId -> Optional.of(new ScoringPolicyPin(POLICY_ID, POLICY_HASH, 4, 2, 120));
      PinnedQuestionCatalog catalog =
          wanted -> wanted.contains(Q1) ? Map.of(Q1, q1) : Map.of();
      GradingKeySource keys =
          wanted -> wanted.contains(Q1) ? Map.of(Q1, new GradingKey(Q1, q1.contentHash(), Q1_OPT_A)) : Map.of();
      Transactions tx = Supplier::get;
      AttemptStore store =
          new AttemptStore() {
            @Override
            public void insert(Attempt attempt, Map<UUID, String> contentHashes) {
              attempts.put(attempt.id(), new StoredAttempt(attempt, contentHashes));
            }

            @Override
            public Optional<StoredAttempt> find(UUID userId, UUID attemptId) {
              StoredAttempt s = attempts.get(attemptId);
              return s != null && s.attempt().userId().equals(userId) ? Optional.of(s) : Optional.empty();
            }

            @Override
            public Optional<StoredAttempt> lock(UUID userId, UUID attemptId) {
              return find(userId, attemptId);
            }

            @Override
            public void upsertAnswer(UUID attemptId, UUID questionVersionId, UUID selectedOptionId, Instant answeredAt) {
              StoredAttempt cur = attempts.get(attemptId);
              attempts.put(attemptId, new StoredAttempt(cur.attempt().answer(questionVersionId, selectedOptionId, answeredAt), cur.contentHashes()));
            }

            @Override
            public void markSubmitted(UUID attemptId, Instant submittedAt) {
              StoredAttempt cur = attempts.get(attemptId);
              attempts.put(attemptId, new StoredAttempt(cur.attempt().submit(submittedAt), cur.contentHashes()));
            }

            @Override
            public void insertResult(ResultRow result, List<SectionTally> sections) {
              resultsByAttempt.put(result.attemptId(), new StoredResult(result.resultId(), result.attemptId(), sections));
              Map<String, Object> view = new LinkedHashMap<>();
              view.put("id", result.resultId().toString());
              view.put("origin", "SPRING_ATTEMPT");
              view.put("resultDate", result.resultDate().toString());
              view.put("name", result.name());
              view.put("publisher", null);
              view.put("type", null);
              view.put("totalQuestions", result.totalQuestions());
              view.put(
                  "sections",
                  sections.stream()
                      .map(
                          s -> {
                            Map<String, Object> sec = new LinkedHashMap<>();
                            sec.put("sectionKey", s.section());
                            sec.put("curriculumSubjectId", null);
                            sec.put("mappingStatus", "NOT_APPLICABLE");
                            sec.put("rightCount", s.correct());
                            sec.put("wrongCount", s.wrong());
                            sec.put("blankCount", s.blank());
                            sec.put("net", s.net());
                            return sec;
                          })
                      .toList());
              resultsByUser.computeIfAbsent(result.userId(), k -> new java.util.ArrayList<>()).add(view);
            }

            @Override
            public Optional<StoredResult> findResult(UUID attemptId) {
              return Optional.ofNullable(resultsByAttempt.get(attemptId));
            }

            @Override
            public void appendOutbox(OutboxEnvelope envelope) {}
          };
      this.service =
          new AttemptService(
              preparations,
              policies,
              catalog,
              keys,
              store,
              tx,
              Clock.fixed(Instant.parse("2026-11-20T10:15:30.123456Z"), ZoneOffset.UTC),
              () -> UUID.fromString(String.format("00000000-0000-4000-8000-%012d", ids.getAndIncrement())));
      this.resultsReader =
          new AssessmentResultsReader() {
            @Override
            public List<Map<String, Object>> listForUser(UUID userId) {
              return resultsByUser.getOrDefault(userId, List.of());
            }
          };
    }
  }
}
