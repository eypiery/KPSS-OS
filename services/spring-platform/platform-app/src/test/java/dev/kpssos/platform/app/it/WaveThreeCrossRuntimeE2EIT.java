package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.bootstrap.LocalBootstrapCommand;
import dev.kpssos.platform.app.bootstrap.LocalBootstrapReport;
import dev.kpssos.platform.app.bootstrap.LocalBootstrapRunner;
import dev.kpssos.platform.foundation.testsupport.CrossRuntimeNode;
import dev.kpssos.platform.preparation.BaselineTarget;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * Wave 3 {@code W3-N6} (WAVE3_CLOSURE.md, MIGRATION_ROADMAP §M13.2 / §M13.4) — the CROSS-RUNTIME end-to-end, on one
 * real PostgreSQL 17 container, with NO stand-in for either runtime:
 *
 * <pre>
 *   NODE (child processes, src/test/__tests__/cross-runtime/w3-n6-node-driver.ts)
 *     snapshot : a LOCAL Core database (every committed Core migration, catalogue rows from the real seed data)
 *                → the REAL exporter CLI scripts/export-curriculum-snapshot.ts → a snapshot file
 *     serve    : the REAL progress-api / planner-api / exams-api HTTP apps (real schemas, embedded PGlite) holding the
 *                disposable learners' rows, and the REAL BFF selected-Preparation adapter + LearnerHome scope binding
 *   SPRING (this application context: Curriculum Registry + Exam Catalog + Preparation, LOCAL bootstrap enabled)
 *     startup  : publish CurriculumVersion v1 FROM THE NODE SNAPSHOT (SnapshotLegacyCurriculumSource: legacy-id map +
 *                node-for-node reconciliation) → publish ExamVersion v1 → baseline migration over HttpLegacyLearnerSource
 *                reading the REAL Node evidence routes → all three reconcilers
 *     route    : GET /v1/internal/preparation/selected — BOUND by contract and ON by default (W3-OWN-4; no flag set here)
 *   NODE BFF → SPRING: the adapter resolves the session user's selected Preparation through that route and the scope
 *     binding serves a LearnerHome read model only when it is scoped to that Preparation.
 * </pre>
 *
 * Supplied by the test (honest scope): the BFF session (the user id and that user's own access token, minted by the
 * suite's test JWKS — in production Supabase issues it) and the LearnerHome read model (a contract-valid response whose
 * {@code preparationId} the test chooses; the real read-api worker is not part of this run). The dashboard module itself
 * is not loaded here (it needs a Next request scope); its wiring onto the same {@code readScopedLearnerHome} is proven by
 * {@code src/test/w3n7-preparation-forwarding.test.ts}. Synthetic learners and credentials only.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(WaveThreeCrossRuntimeE2EIT.ItBeans.class)
class WaveThreeCrossRuntimeE2EIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String DRIVER = "src/test/__tests__/cross-runtime/w3-n6-node-driver.ts";
  private static final String PW = "syn_w3n6_it_pw";
  private static final String PLATFORM_CREDENTIAL = "synthetic-w3n6-platform-preparation-credential";
  private static final String CORE_CREDENTIAL = "synthetic-w3n6-core-to-spring-credential";
  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;
  private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

  /** Learners WITH legacy state, spread over the three owners (first nibbles chosen so uuid order is non-trivial). */
  private static final Map<String, Map<String, List<String>>> LEARNERS = new LinkedHashMap<>();

  static {
    LEARNERS.put("10000000-0000-4000-8000-0000000f0001", Map.of("progress", List.of("USER_TOPIC_PROGRESS", "STUDY_SESSIONS")));
    LEARNERS.put("20000000-0000-4000-8000-0000000f0002", Map.of("planner", List.of("PROGRAM_DAYS", "TASKS")));
    LEARNERS.put("30000000-0000-4000-8000-0000000f0003", Map.of("assessment", List.of("EXAMS", "EXAM_TOPIC_RESULTS")));
    LEARNERS.put(
        "f0000000-0000-4000-8000-0000000f0004",
        Map.of("progress", List.of("SR_REVIEWS"), "planner", List.of("TASKS"), "assessment", List.of("EXAM_SUBJECT_RESULTS")));
    LEARNERS.put("a0000000-0000-4000-8000-0000000f0005", Map.of("progress", List.of("WRONG_ANSWERS")));
  }

  /** An account with NO learner state in any owner — it must never get a baseline or a selection. */
  private static final String STATELESS = "50000000-0000-4000-8000-0000000f0099";

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_w3n6")
          .withUsername("w3n6_admin")
          .withPassword("w3n6_admin_pw");

  private static final Path SNAPSHOT;
  private static final JsonNode SNAPSHOT_RESULT;
  private static final CrossRuntimeNode.Running NODE;

  static {
    DB.start();
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      for (String role : new String[] {"kpss_curriculum_registry_app", "kpss_exam_catalog_app", "kpss_preparation_app"}) {
        s.execute("DROP ROLE IF EXISTS " + role);
        s.execute("CREATE ROLE " + role + " LOGIN PASSWORD '" + PW + "'");
      }
      s.execute("CREATE DATABASE xrt_w3n6_core");
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the roles / the local Core database", e);
    }
    try {
      SNAPSHOT = Files.createTempFile("w3n6-core-curriculum-snapshot", ".json");
    } catch (java.io.IOException e) {
      throw new IllegalStateException(e);
    }
    String coreJdbc = DB.getJdbcUrl().replace("/kpss_platform_w3n6", "/xrt_w3n6_core");
    ObjectNode snapshotInput = JSON.createObjectNode();
    snapshotInput.put("coreUrl", CrossRuntimeNode.postgresUrl(coreJdbc, DB.getUsername(), DB.getPassword()));
    snapshotInput.put("out", SNAPSHOT.toString());
    SNAPSHOT_RESULT = CrossRuntimeNode.runOnce(DRIVER, "snapshot", snapshotInput.toString(), Duration.ofMinutes(4));

    ObjectNode serveInput = JSON.createObjectNode();
    serveInput.put("platformCredential", PLATFORM_CREDENTIAL);
    ArrayNode learners = serveInput.putArray("learners");
    LEARNERS.forEach(
        (userId, datasets) -> {
          ObjectNode l = learners.addObject();
          l.put("userId", userId);
          ObjectNode d = l.putObject("datasets");
          datasets.forEach((owner, labels) -> labels.forEach(label -> d.withArray(owner).add(label)));
        });
    NODE = CrossRuntimeNode.start(DRIVER, serveInput.toString(), Duration.ofMinutes(3), "serve");
  }

  @LocalServerPort int port;
  @Autowired LocalBootstrapCommand command;
  @Autowired LocalBootstrapRunner runner;

  @DynamicPropertySource
  static void props(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", DB::getJdbcUrl);
    registry.add("spring.datasource.username", DB::getUsername);
    registry.add("spring.datasource.password", DB::getPassword);
    registry.add("kpss.platform.environment", () -> "test");
    registry.add("kpss.platform.curriculum.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.curriculum.datasource.username", () -> "kpss_curriculum_registry_app");
    registry.add("kpss.platform.curriculum.datasource.password", () -> PW);
    registry.add("kpss.platform.examcatalog.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.examcatalog.datasource.username", () -> "kpss_exam_catalog_app");
    registry.add("kpss.platform.examcatalog.datasource.password", () -> PW);
    registry.add("kpss.platform.preparation.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.preparation.datasource.username", () -> "kpss_preparation_app");
    registry.add("kpss.platform.preparation.datasource.password", () -> PW);
    // the selected route is BOUND and on by default (W3-OWN-4): no route property is set here on purpose
    registry.add("kpss.platform.auth.jwks-uri", () -> "https://kpss-os.test/.well-known/jwks.json");
    registry.add("kpss.platform.auth.issuer", () -> dev.kpssos.platform.foundation.testsupport.JwksTestFixture.ISSUER);
    registry.add("kpss.platform.auth.audience", () -> dev.kpssos.platform.foundation.testsupport.JwksTestFixture.AUDIENCE);
    registry.add("kpss.platform.workload.caller-registry-json", () -> "{\"core\":\"" + CORE_CREDENTIAL + "\"}");
    registry.add("kpss.platform.bootstrap.local.enabled", () -> "true");
    registry.add("kpss.platform.bootstrap.local.batch-size", () -> "2");
    registry.add("kpss.platform.bootstrap.local.curriculum-snapshot-path", SNAPSHOT::toString);
    registry.add("kpss.platform.bootstrap.local.learner-source.progress-base-url", () -> NODE.ready().get("progressBaseUrl").asText());
    registry.add("kpss.platform.bootstrap.local.learner-source.planner-base-url", () -> NODE.ready().get("plannerBaseUrl").asText());
    registry.add("kpss.platform.bootstrap.local.learner-source.exams-base-url", () -> NODE.ready().get("examsBaseUrl").asText());
    registry.add("kpss.platform.bootstrap.local.learner-source.credential", () -> PLATFORM_CREDENTIAL);
  }

  @AfterAll
  static void stop() throws Exception {
    NODE.close();
    DB.stop();
    Files.deleteIfExists(SNAPSHOT);
  }

  // ---- helpers ------------------------------------------------------------

  private static List<Map<String, Object>> query(String sql, Object... params) {
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        PreparedStatement ps = c.prepareStatement(sql)) {
      for (int i = 0; i < params.length; i++) ps.setObject(i + 1, params[i]);
      try (ResultSet rs = ps.executeQuery()) {
        List<Map<String, Object>> rows = new ArrayList<>();
        while (rs.next()) {
          Map<String, Object> row = new LinkedHashMap<>();
          for (int col = 1; col <= rs.getMetaData().getColumnCount(); col++) row.put(rs.getMetaData().getColumnLabel(col), rs.getObject(col));
          rows.add(row);
        }
        return rows;
      }
    } catch (Exception e) {
      throw new IllegalStateException("query failed: " + sql, e);
    }
  }

  private static JsonNode control(String method, String path, String body) throws Exception {
    HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(NODE.ready().get("controlUrl").asText() + path)).timeout(Duration.ofSeconds(30));
    b = "POST".equals(method) ? b.POST(HttpRequest.BodyPublishers.ofString(body)) : b.GET();
    HttpResponse<String> r = HTTP.send(b.build(), HttpResponse.BodyHandlers.ofString());
    assertThat(r.statusCode()).as("Node control endpoint: " + r.body() + " / " + NODE.stderrSoFar()).isEqualTo(200);
    return JSON.readTree(r.body());
  }

  /** One BFF read through the real Node adapter against this Spring app. */
  private JsonNode bff(String sessionUser, String tokenSubject, String coreCredential, String readModelPreparationId) throws Exception {
    ObjectNode in = JSON.createObjectNode();
    in.put("springBaseUrl", "http://127.0.0.1:" + port);
    in.put("userId", sessionUser);
    in.put("token", AbstractAppIT.JWKS.validToken(UUID.fromString(tokenSubject)));
    if (coreCredential != null) in.put("coreCredential", coreCredential);
    if (readModelPreparationId != null) in.put("readModelPreparationId", readModelPreparationId);
    return control("POST", "/bff/selected-preparation", in.toString());
  }

  private static String baselineOf(String learner) {
    return TARGET.baselinePreparationId(UUID.fromString(learner)).toString();
  }

  // ---- the proof ------------------------------------------------------------

  @Test
  void theBootstrapRanCleanFromTheNodeSnapshotAndTheRealNodeOwners_andASecondRunIsANoOp() throws Exception {
    assertThat(SNAPSHOT_RESULT.get("format").asText()).isEqualTo("kpss-core-curriculum-snapshot/v1");
    assertThat(SNAPSHOT_RESULT.get("unresolvedSubjects").asInt()).isZero();
    assertThat(SNAPSHOT_RESULT.get("unresolvedTopics").asInt()).isZero();

    LocalBootstrapReport first = runner.lastReport();
    assertThat(first).as("the bootstrap ran at startup").isNotNull();
    assertThat(first.clean()).as(String.join("\n", first.lines())).isTrue();
    assertThat(first.curriculumSource()).as("published from the Node-exported Core snapshot").isEqualTo("core-snapshot");
    assertThat(first.curriculumReconciliation().isNodeForNodeMatch()).isTrue();
    assertThat(first.legacyTopicIdsMapped()).isEqualTo(SNAPSHOT_RESULT.get("coreTopics").size());
    assertThat(first.examReconciliation().isExactMatch()).isTrue();
    assertThat(first.baselineMigration().completed()).isTrue();
    assertThat(first.preparationReconciliation().confirmedLearners()).isEqualTo(LEARNERS.size());
    assertThat(first.preparationReconciliation().migratedBaselineCount()).isEqualTo(LEARNERS.size());

    JsonNode reads = control("GET", "/owners/reads", "");
    assertThat(reads.get("progress").asInt()).as("Spring read the real progress-api evidence route").isPositive();
    assertThat(reads.get("planner").asInt()).as("Spring read the real planner-api evidence route").isPositive();
    assertThat(reads.get("assessment").asInt()).as("Spring read the real exams-api evidence route").isPositive();

    LocalBootstrapReport second = command.run("w3n6-bootstrap-rerun");
    assertThat(second.clean()).as(String.join("\n", second.lines())).isTrue();
    assertThat(second.curriculumVersionId()).isEqualTo(first.curriculumVersionId());
    assertThat(second.examVersionId()).isEqualTo(first.examVersionId());
    assertThat(second.baselineMigration().created()).isZero();
    assertThat(query("SELECT count(*) AS n FROM curriculum_registry.curriculum_version").get(0).get("n")).isEqualTo(1L);
    assertThat(String.join("\n", second.lines())).doesNotContain(LEARNERS.keySet().iterator().next()).doesNotContain(PLATFORM_CREDENTIAL);
  }

  @Test
  void everyPublishedSubjectAndTopicCarriesTheCoreRowIdTheNodeExporterRead() {
    Set<String> coreTopicIds = new HashSet<>();
    SNAPSHOT_RESULT.get("coreTopics").forEach(t -> coreTopicIds.add(t.get("legacyTopicId").asText()));
    Set<String> coreSubjectIds = new HashSet<>();
    SNAPSHOT_RESULT.get("coreSubjects").forEach(id -> coreSubjectIds.add(id.asText()));

    Set<String> publishedTopicIds = new HashSet<>();
    for (Map<String, Object> r : query("SELECT legacy_topic_id::text AS id FROM curriculum_registry.curriculum_topic")) {
      assertThat(r.get("id")).as("every published topic has a legacy id").isNotNull();
      publishedTopicIds.add((String) r.get("id"));
    }
    Set<String> publishedSubjectIds = new HashSet<>();
    for (Map<String, Object> r : query("SELECT legacy_subject_id::text AS id FROM curriculum_registry.curriculum_subject")) {
      assertThat(r.get("id")).as("every published subject has a legacy id").isNotNull();
      publishedSubjectIds.add((String) r.get("id"));
    }
    assertThat(publishedTopicIds).as("legacy_topic_id -> curriculum_topic_id map is exactly the Core rows").isEqualTo(coreTopicIds);
    assertThat(publishedSubjectIds).isEqualTo(coreSubjectIds);
  }

  @Test
  void exactlyOneMigrationBaselinePerLearnerWithState_andNoneForTheStatelessAccount() {
    for (String learner : LEARNERS.keySet()) {
      List<Map<String, Object>> rows =
          query("SELECT id::text AS id FROM preparation.preparation WHERE user_id = ?::uuid AND origin = 'migration_baseline'", learner);
      assertThat(rows).as(learner).hasSize(1);
      assertThat(rows.get(0).get("id")).isEqualTo(baselineOf(learner));
    }
    assertThat(query("SELECT count(*) AS n FROM preparation.preparation WHERE user_id = ?::uuid", STATELESS).get(0).get("n")).isEqualTo(0L);
    assertThat(query("SELECT count(*) AS n FROM preparation.preparation").get(0).get("n")).isEqualTo((long) LEARNERS.size());
  }

  @Test
  void theNodeBffAdapterRoundTripsThroughTheBoundSpringRoute_forEveryLearner() throws Exception {
    for (String learner : LEARNERS.keySet()) {
      JsonNode r = bff(learner, learner, CORE_CREDENTIAL, baselineOf(learner));

      JsonNode selection = r.get("selection");
      assertThat(selection.get("kind").asText()).as(learner + " " + r).isEqualTo("resolved");
      JsonNode p = selection.get("preparation");
      assertThat(p.get("id").asText()).isEqualTo(baselineOf(learner));
      assertThat(p.get("userId").asText()).isEqualTo(learner);
      assertThat(p.get("origin").asText()).isEqualTo("migration_baseline");
      assertThat(p.get("examVersionId").asText()).isEqualTo(TARGET.examVersionId().toString());
      assertThat(p.get("curriculumVersionId").asText()).isEqualTo(TARGET.curriculumVersionId().toString());
      assertThat(r.get("responseIsContractValid").asBoolean()).as("Spring's body satisfies the Node contract guard").isTrue();

      // exactly one exactly-empty GET of the bound route, as the BFF workload with the session user's own token
      assertThat(r.get("calls")).hasSize(1);
      JsonNode call = r.get("calls").get(0);
      assertThat(call.get("method").asText()).isEqualTo("GET");
      assertThat(call.get("path").asText()).isEqualTo("/v1/internal/preparation/selected");
      assertThat(call.get("query").asText()).isEmpty();
      assertThat(call.get("hasBody").asBoolean()).isFalse();
      assertThat(call.get("caller").asText()).isEqualTo("core");
      assertThat(call.get("bearerIsSessionToken").asBoolean()).isTrue();
      assertThat(call.get("status").asInt()).isEqualTo(200);

      // the LearnerHome read model scoped to that Preparation is served
      assertThat(r.get("scope").get("outcome").asText()).isEqualTo("match");
      assertThat(r.get("scope").get("servedPreparationId").asText()).isEqualTo(baselineOf(learner));
    }
  }

  @Test
  void theBffFailsClosedOnEveryNonMatchingAnswerFromTheRealRoute() throws Exception {
    String learner = LEARNERS.keySet().iterator().next();
    String other = "a0000000-0000-4000-8000-0000000f0005";

    // no state → no selection: the owner's TYPED NO_SELECTED_PREPARATION, never a substitute Preparation
    JsonNode none = bff(STATELESS, STATELESS, CORE_CREDENTIAL, baselineOf(learner));
    assertThat(none.get("selection").get("kind").asText()).isEqualTo("none");
    assertThat(none.get("calls").get(0).get("status").asInt()).isEqualTo(404);
    assertThat(none.get("scope").get("outcome").asText()).isEqualTo("no_selection");
    assertThat(none.get("scope").get("servedPreparationId").isNull()).isTrue();

    // the read model is scoped to a DIFFERENT Preparation than Spring's selection → not served
    JsonNode mismatch = bff(learner, learner, CORE_CREDENTIAL, baselineOf(other));
    assertThat(mismatch.get("selection").get("kind").asText()).isEqualTo("resolved");
    assertThat(mismatch.get("scope").get("outcome").asText()).isEqualTo("mismatch");
    assertThat(mismatch.get("scope").get("servedPreparationId").isNull()).isTrue();

    // a token of ANOTHER user: Spring answers for the token's subject, the adapter refuses it for this session
    JsonNode wrongUser = bff(learner, other, CORE_CREDENTIAL, baselineOf(learner));
    assertThat(wrongUser.get("selection").get("kind").asText()).isEqualTo("unavailable");
    assertThat(wrongUser.get("selection").get("reason").asText()).isEqualTo("user_mismatch");
    assertThat(wrongUser.get("scope").get("servedPreparationId").isNull()).isTrue();

    // a wrong BFF workload credential: refused by Spring
    JsonNode refused = bff(learner, learner, "synthetic-w3n6-wrong-credential", baselineOf(learner));
    assertThat(refused.get("selection").get("kind").asText()).isEqualTo("unavailable");
    assertThat(refused.get("selection").get("reason").asText()).isEqualTo("auth_refused");
    assertThat(refused.get("scope").get("outcome").asText()).isEqualTo("selection_unavailable");

    // no credential configured: no call is made at all
    JsonNode unconfigured = bff(learner, learner, null, baselineOf(learner));
    assertThat(unconfigured.get("selection").get("reason").asText()).isEqualTo("not_configured");
    assertThat(unconfigured.get("calls")).isEmpty();
  }

  @TestConfiguration
  static class ItBeans {
    @Bean
    com.nimbusds.jose.jwk.source.JWKSource<com.nimbusds.jose.proc.SecurityContext> testJwkSource() {
      return AbstractAppIT.JWKS.jwkSource();
    }
  }
}
