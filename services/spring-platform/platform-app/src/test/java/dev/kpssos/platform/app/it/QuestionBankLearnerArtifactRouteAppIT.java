package dev.kpssos.platform.app.it;

import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.CONTENT_API;
import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.CONTENT_API_CREDENTIAL;
import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.CORE_CREDENTIAL;
import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.JSON;
import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.JWKS;
import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.LEGACY_SECRET;
import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.READ_API_CREDENTIAL;
import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.contentApi;
import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.forbiddenKeys;
import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.get;
import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.getBytes;
import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.registry;
import static dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.workload;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.QuestionBankGetLearnerQuestionArtifactResponse;
import dev.kpssos.platform.app.it.KnowledgeEngineDeliveryRouteAppIT.DeliveryContract;
import dev.kpssos.platform.app.questionbank.LearnerQuestionArtifactController;
import dev.kpssos.platform.app.questionbank.LearnerQuestionArtifactRouteConfiguration;
import dev.kpssos.platform.app.questionbank.PublishedLearnerArtifactReader;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.context.ConfigurableApplicationContext;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * W6-T exit evidence (WAVE6_EXECUTION_BRIEF §2 T3, §4 W6-T; D-W6-13): the REAL application against real PostgreSQL 17 with
 * the Question Bank context wired and its 487-question baseline imported through the real operator path ({@code
 * kpss.platform.questionbank.baseline-import.enabled}; no version or outbox row is inserted by SQL).
 *
 * <ol>
 *   <li><b>absent by default</b> — with the Question Bank wired and the switch missing (or {@code false}), no controller /
 *       reader bean exists and {@code GET …/learner-artifact} is an ordinary 404, even for the content-api workload;
 *   <li><b>enabled with the secure DataSource UNCONFIGURED</b> — every baseline version returns 200; the response validates
 *       against the W6-C schema (strict Jackson into the generated type + structural Draft 2020-12 walk, brief §4 W6-S
 *       method); {@code sha256(JCS(rebuilt QuestionBankPublishedQuestionBody))} — computed with the Knowledge Engine's
 *       independent RFC 8785 implementation — equals the outbox event's {@code payload.contentHash}; the recursive
 *       forbidden-key scan is empty and no unreleased rationale of the secret table appears;
 *   <li>caller allow-list as in W6-S (only {@code content-api}; authorized before the id is parsed); the Stage-0 principal
 *       is denied; unknown id 404; malformed id 400; two calls are byte-identical;
 *   <li>the switch on without the Question Bank context refuses startup with a message naming keys only.
 * </ol>
 *
 * <p>Every credential is an obviously synthetic test string. Fails, never skips, without Docker.
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class QuestionBankLearnerArtifactRouteAppIT {

  private static final String QB_ROLE = "kpss_question_bank_app";
  private static final String QB_PW = "syn_w6t_qb_pw";
  private static final int POOL_QUESTIONS = 487;
  private static final String PATH_PREFIX = "/v1/internal/question-bank/question-versions/";
  private static final String RESPONSE_SCHEMA = "contracts/schema/queries/question-bank.get-learner-question-artifact.v1.json";
  private static final String RESPONSE_DEF = "#/$defs/QuestionBankGetLearnerQuestionArtifactResponse";

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_w6t")
          .withUsername("w6t_admin")
          .withPassword("w6t_admin_pw");

  static {
    DB.start();
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      s.execute("DROP ROLE IF EXISTS " + QB_ROLE);
      s.execute("CREATE ROLE " + QB_ROLE + " LOGIN PASSWORD '" + QB_PW + "'");
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the question bank runtime role", e);
    }
  }

  private static ConfigurableApplicationContext enabled;

  @AfterAll
  static void stop() {
    if (enabled != null) enabled.close();
    DB.stop();
  }

  private static String path(String id) {
    return PATH_PREFIX + id + "/learner-artifact";
  }

  // ---- 1. absent by default (this boot also imports the baseline through the operator path) -------------------------

  @Test
  @Order(1)
  void theRouteIsAbsentByDefault() throws Exception {
    Map<String, String> props = qbProps();
    props.put("kpss.platform.workload.caller-registry-json", registry());
    props.put("kpss.platform.questionbank.baseline-import.enabled", "true");
    try (ConfigurableApplicationContext ctx = KnowledgeEngineDeliveryRouteAppIT.boot(props)) {
      assertThat(ctx.getBeanNamesForType(LearnerQuestionArtifactController.class)).isEmpty();
      assertThat(ctx.getBeanNamesForType(PublishedLearnerArtifactReader.class)).isEmpty();
      assertThat(ctx.getBeanNamesForType(LearnerQuestionArtifactRouteConfiguration.class)).isEmpty();
      assertThat(ctx.containsBean("questionBankPublishedQuestionVersionReader")).as("the QB context IS wired").isTrue();
      List<String> ids = versionIds();
      assertThat(ids).hasSize(POOL_QUESTIONS);
      HttpResponse<String> r = get(ctx, path(ids.get(0)), contentApi());
      assertThat(r.statusCode()).isEqualTo(404);
      assertThat(r.body()).doesNotContain("\"artifact\"");
    }
    Map<String, String> off = qbProps();
    off.put(LearnerQuestionArtifactRouteConfiguration.ENABLED_PROPERTY, "false");
    off.put("kpss.platform.workload.caller-registry-json", registry());
    try (ConfigurableApplicationContext ctx = KnowledgeEngineDeliveryRouteAppIT.boot(off)) {
      assertThat(ctx.getBeanNamesForType(LearnerQuestionArtifactController.class)).isEmpty();
      assertThat(get(ctx, path(versionIds().get(0)), contentApi()).statusCode()).isEqualTo(404);
    }
  }

  // ---- 2. enabled, secure plane unconfigured: every baseline version --------------------------------------------------

  @Test
  @Order(2)
  void everyBaselineVersionIsServedContractValidWithTheSecurePlaneUnconfigured() throws Exception {
    ConfigurableApplicationContext ctx = enabled();
    assertThat(ctx.containsBean("questionBankSecureDataSource")).as("the secure DataSource is NOT configured").isFalse();
    Map<String, String> eventHashes =
        pairs("SELECT envelope->'payload'->>'questionVersionId', envelope->'payload'->>'contentHash' FROM question_bank.platform_outbox");
    Map<String, String> unreleased =
        pairs("SELECT question_version_id::text, unreleased_rationale FROM question_bank.question_version_secret WHERE unreleased_rationale IS NOT NULL AND length(unreleased_rationale) >= 12");
    assertThat(eventHashes).hasSize(POOL_QUESTIONS);
    int served = 0;
    for (String id : new TreeSet<>(versionIds())) {
      HttpResponse<String> r = get(ctx, path(id), contentApi());
      assertThat(r.statusCode()).as("%s: %s", id, r.statusCode() == 200 ? "" : r.body()).isEqualTo(200);
      assertThat(r.headers().firstValue("cache-control").orElse("")).contains("no-store");
      JsonNode response = JSON.readTree(r.body());
      assertThat(DeliveryContract.violations(response, RESPONSE_SCHEMA, RESPONSE_DEF)).as("schema violations of %s", id).isEmpty();
      QuestionBankGetLearnerQuestionArtifactResponse typed = DeliveryContract.deserializeStrict(response, QuestionBankGetLearnerQuestionArtifactResponse.class);
      assertThat(typed.getQuestionVersionId()).isEqualTo(id);
      assertThat(typed.getArtifact()).isNotNull();
      assertThat(response.get("artifact").get("questionVersionId").asText()).isEqualTo(id);

      // C24: rebuild QuestionBankPublishedQuestionBody from the answer and hash it with an INDEPENDENT RFC 8785 (KE's)
      JsonNode artifact = response.get("artifact");
      ObjectNode rebuilt = JSON.createObjectNode();
      rebuilt.set("questionId", response.get("questionId"));
      rebuilt.set("subject", artifact.get("subject"));
      rebuilt.set("stem", artifact.get("stem"));
      rebuilt.set("options", artifact.get("options"));
      rebuilt.set("difficulty", artifact.get("difficulty"));
      rebuilt.set("conceptIds", artifact.get("conceptIds"));
      rebuilt.set("rationaleReleasePolicy", response.get("rationaleReleasePolicy"));
      rebuilt.set("releasedRationale", artifact.get("releasedRationale"));
      String rebuiltHash = KeContentHash.sha256Hex(KeCanonicalJson.canonicalize(rebuilt));
      assertThat(rebuiltHash).as("%s rebuilt body hash = event payload.contentHash", id).isEqualTo(eventHashes.get(id));
      assertThat(response.get("contentHash").asText()).isEqualTo(eventHashes.get(id));

      assertThat(forbiddenKeys(response)).as(id).isEmpty();
      if (unreleased.containsKey(id)) assertThat(r.body()).as("no unreleased rationale of %s", id).doesNotContain(unreleased.get(id));
      served++;
    }
    assertThat(served).isEqualTo(POOL_QUESTIONS);
  }

  // ---- 3. caller allow-list, stage 0, unknown / malformed, byte identity -------------------------------------------

  @Test
  @Order(3)
  void onlyTheContentApiWorkloadIsAllowed_authorizedBeforeTheIdIsParsed() throws Exception {
    ConfigurableApplicationContext ctx = enabled();
    String id = versionIds().get(0);
    assertThat(get(ctx, path(id), contentApi()).statusCode()).isEqualTo(200);
    List<Map<String, String>> denied =
        List.of(
            workload("read-api", READ_API_CREDENTIAL),
            workload("core", CORE_CREDENTIAL),
            workload("stage0-legacy", LEGACY_SECRET),
            workload("unknown-worker", CONTENT_API_CREDENTIAL),
            workload(CONTENT_API, READ_API_CREDENTIAL),
            workload(CONTENT_API, null),
            Map.of(),
            Map.of("authorization", "Bearer " + JWKS.validToken(UUID.randomUUID())),
            Map.of("authorization", "Bearer " + CONTENT_API_CREDENTIAL));
    for (Map<String, String> headers : denied) {
      HttpResponse<String> r = get(ctx, path(id), headers);
      assertThat(r.statusCode()).as("denied: %s", headers.keySet()).isIn(401, 403);
      assertThat(r.body()).doesNotContain("\"artifact\"").doesNotContain(id);
      assertThat(get(ctx, path("NOT-A-UUID"), headers).statusCode()).as("malformed, %s", headers.keySet()).isIn(401, 403);
    }
    for (Map<String, String> headers : List.of(workload("read-api", READ_API_CREDENTIAL), workload("core", CORE_CREDENTIAL))) {
      assertThat(get(ctx, path(id), headers).statusCode()).as("a registered non-allowlisted workload").isEqualTo(403);
    }
    assertThat(get(ctx, path("NOT-A-UUID"), contentApi()).statusCode()).isEqualTo(400);
    assertThat(get(ctx, path(id.toUpperCase(java.util.Locale.ROOT)), contentApi()).statusCode()).isEqualTo(400);
    HttpResponse<String> unknown = get(ctx, path(UUID.randomUUID().toString()), contentApi());
    assertThat(unknown.statusCode()).isEqualTo(404);
    assertThat(JSON.readTree(unknown.body()).get("code").asText()).isEqualTo("NOT_FOUND");
  }

  @Test
  @Order(4)
  void twoCallsAreByteIdentical() throws Exception {
    ConfigurableApplicationContext ctx = enabled();
    for (String id : versionIds().subList(0, 25)) {
      HttpResponse<byte[]> first = getBytes(ctx, path(id), contentApi());
      HttpResponse<byte[]> second = getBytes(ctx, path(id), contentApi());
      assertThat(first.statusCode()).isEqualTo(200);
      assertThat(second.body()).as(id).isEqualTo(first.body());
    }
  }

  @Test
  @Order(5)
  void theStage0LegacyPrincipalIsDenied() throws Exception {
    Map<String, String> props = qbProps();
    props.put(LearnerQuestionArtifactRouteConfiguration.ENABLED_PROPERTY, "true");
    props.put("kpss.platform.workload.legacy-secret", LEGACY_SECRET);
    try (ConfigurableApplicationContext ctx = KnowledgeEngineDeliveryRouteAppIT.boot(props)) {
      String p = path(versionIds().get(0));
      assertThat(get(ctx, p, Map.of("x-service-auth", LEGACY_SECRET)).statusCode()).isEqualTo(403);
      assertThat(get(ctx, p, workload(CONTENT_API, LEGACY_SECRET)).statusCode()).as("Stage 0 never verifies the caller id").isEqualTo(403);
      assertThat(get(ctx, p, Map.of("authorization", "Bearer " + LEGACY_SECRET)).statusCode()).isEqualTo(403);
    }
  }

  @Test
  @Order(6)
  void theSwitchWithoutTheQuestionBankContextRefusesStartup() {
    Map<String, String> props = KnowledgeEngineDeliveryRouteAppIT.baseProps(DB);
    props.put(LearnerQuestionArtifactRouteConfiguration.ENABLED_PROPERTY, "true");
    props.put("kpss.platform.workload.caller-registry-json", registry());
    assertThatThrownBy(() -> KnowledgeEngineDeliveryRouteAppIT.boot(props).close())
        .hasStackTraceContaining(LearnerQuestionArtifactRouteConfiguration.ENABLED_PROPERTY + "=true requires the Question Bank context");
  }

  // ---- harness ------------------------------------------------------------------------------------------------------

  private static synchronized ConfigurableApplicationContext enabled() {
    if (enabled == null) {
      Map<String, String> props = qbProps();
      props.put(LearnerQuestionArtifactRouteConfiguration.ENABLED_PROPERTY, "true");
      props.put("kpss.platform.workload.caller-registry-json", registry());
      enabled = KnowledgeEngineDeliveryRouteAppIT.boot(props);
    }
    return enabled;
  }

  private static Map<String, String> qbProps() {
    Map<String, String> props = new LinkedHashMap<>(KnowledgeEngineDeliveryRouteAppIT.baseProps(DB));
    props.put("kpss.platform.questionbank.datasource.jdbc-url", DB.getJdbcUrl());
    props.put("kpss.platform.questionbank.datasource.username", QB_ROLE);
    props.put("kpss.platform.questionbank.datasource.password", QB_PW);
    return props;
  }

  private static Connection admin() throws Exception {
    return DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
  }

  private static List<String> versionIds() throws Exception {
    List<String> out = new ArrayList<>();
    try (Connection c = admin(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery("SELECT id::text FROM question_bank.question_version ORDER BY id")) {
      while (rs.next()) out.add(rs.getString(1));
    }
    return out;
  }

  private static Map<String, String> pairs(String sql) throws Exception {
    Map<String, String> out = new HashMap<>();
    try (Connection c = admin(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
      while (rs.next()) out.put(rs.getString(1), rs.getString(2));
    }
    return out;
  }
}
