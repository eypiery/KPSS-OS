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
import dev.kpssos.contracts.generated.KeGetContentVersionDeliveryResponse;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.knowledgeengine.ContentVersionDeliveryController;
import dev.kpssos.platform.app.knowledgeengine.ContentVersionDeliveryRouteConfiguration;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryService;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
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
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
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
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * W6-S exit evidence (WAVE6_EXECUTION_BRIEF §2 T3, §4 W6-S): the REAL application against real PostgreSQL 17 with the
 * Knowledge Engine context wired and its baseline minted by the real operator backfill from the committed W5-F synthetic
 * snapshot ({@link KnowledgeEngineSnapshotPages}; no ContentVersion is inserted by SQL except the one deliberately
 * tampered row of the integrity case).
 *
 * <ol>
 *   <li><b>absent by default</b> — with the Knowledge Engine wired and the switch missing, no controller / owner-query bean
 *       exists and {@code GET …/delivery} is an ordinary 404, even for the content-api workload;
 *   <li><b>enabled</b> — every baseline ContentVersion answers either 200 with a response that validates against the W6-C
 *       schema (strict Jackson into the generated type + structural Draft 2020-12 walk, brief §4 W6-S method), whose
 *       {@code deliveryHash} recomputes, whose {@code contentHash} equals the stored row AND the outbox event's {@code
 *       payload.contentHash}, with no forbidden learner key at any depth; or 422 {@code NOT_DELIVERABLE} with a stable W6-K
 *       reason; at least one is delivered; every answer is {@code no-store};
 *   <li>caller allow-list — only {@code content-api} gets 200; {@code read-api}, {@code core}, an unknown caller, a wrong
 *       credential, no credential and an end-user bearer get 403 (authorized before the id is parsed: a malformed id is
 *       still 403 for them, 400 for content-api); the Stage-0 {@code stage0-legacy} principal gets 403;
 *   <li>unknown id 404, tampered stored body 500 {@code INTEGRITY_FAILURE}; two calls with no intervening publish return
 *       byte-identical bodies (C7);
 *   <li>the switch on without the Knowledge Engine context refuses startup with a message naming keys only;
 *   <li>a Knowledge Engine datastore outage (runtime role cannot log in, its sessions terminated) is 503 {@code
 *       SERVICE_UNAVAILABLE}, not a generic 500, and the route recovers once the role is restored.
 * </ol>
 *
 * <p>Every credential is an obviously synthetic test string. Fails, never skips, without Docker.
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class KnowledgeEngineDeliveryRouteAppIT {

  static final String CONTENT_API = "content-api";
  static final String CONTENT_API_CREDENTIAL = "synthetic-w6s-content-api-credential";
  static final String READ_API_CREDENTIAL = "synthetic-w6s-read-api-credential";
  static final String CORE_CREDENTIAL = "synthetic-w6s-core-credential";
  static final String LEGACY_SECRET = "synthetic-w6s-legacy-universal-secret";
  static final JwksTestFixture JWKS = new JwksTestFixture();
  static final ObjectMapper JSON = new ObjectMapper();

  private static final String KE_ROLE = "kpss_knowledge_engine_app";
  private static final String KE_BACKFILL_ROLE = "kpss_knowledge_engine_backfill";
  private static final String KE_PW = "syn_w6s_ke_pw";
  private static final String KE_BACKFILL_PW = "syn_w6s_ke_bf_pw";
  private static final String RUN_KEY = "w6s-delivery-route-it";
  private static final String PATH_PREFIX = "/v1/internal/knowledge-engine/content-versions/";
  private static final String RESPONSE_SCHEMA = "contracts/schema/queries/knowledge-engine.get-content-version-delivery.v1.json";
  private static final String RESPONSE_DEF = "#/$defs/KeGetContentVersionDeliveryResponse";

  /** The TS {@code QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY}, restated independently of the code under test. */
  static final Pattern FORBIDDEN_KEY =
      Pattern.compile(
          "^(answer.*|correct.*|is_?correct|rubric.*|unreleased.*|rationale_?unreleased|answer_?rationale|solution.*|grading.*"
              + "|explanation.*|why_?wrong|distractors?|misconception.*|scoring.*)$",
          Pattern.CASE_INSENSITIVE);

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_w6s")
          .withUsername("w6s_admin")
          .withPassword("w6s_admin_pw");

  private static final Path SNAPSHOT;

  static {
    DB.start();
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      for (String[] r : new String[][] {{KE_ROLE, KE_PW}, {KE_BACKFILL_ROLE, KE_BACKFILL_PW}}) {
        s.execute("DROP ROLE IF EXISTS " + r[0]);
        s.execute("CREATE ROLE " + r[0] + " LOGIN PASSWORD '" + r[1] + "'");
      }
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the knowledge engine roles", e);
    }
    SNAPSHOT = KnowledgeEngineSnapshotPages.writeFixture();
  }

  private static ConfigurableApplicationContext enabled;

  @AfterAll
  static void stop() {
    if (enabled != null) enabled.close();
    DB.stop();
  }

  // ---- 1. absent by default (this boot also mints the baseline through the operator backfill) ----------------------

  @Test
  @Order(1)
  void theRouteIsAbsentByDefault() throws Exception {
    Map<String, String> props = keProps();
    props.put("kpss.platform.workload.caller-registry-json", registry());
    props.put("kpss.platform.knowledgeengine.backfill.enabled", "true");
    props.put("kpss.platform.knowledgeengine.backfill.datasource.jdbc-url", DB.getJdbcUrl());
    props.put("kpss.platform.knowledgeengine.backfill.datasource.username", KE_BACKFILL_ROLE);
    props.put("kpss.platform.knowledgeengine.backfill.datasource.password", KE_BACKFILL_PW);
    props.put("kpss.platform.knowledgeengine.backfill.snapshot-directory", SNAPSHOT.toString());
    props.put("kpss.platform.knowledgeengine.backfill.run-key", RUN_KEY);
    try (ConfigurableApplicationContext ctx = boot(props)) {
      assertThat(ctx.getBeanNamesForType(ContentVersionDeliveryController.class)).isEmpty();
      assertThat(ctx.getBeanNamesForType(ContentVersionDeliveryQueryService.class)).isEmpty();
      assertThat(ctx.getBeanNamesForType(ContentVersionDeliveryRouteConfiguration.class)).isEmpty();
      assertThat(ctx.containsBean("knowledgeEngineDataSource")).as("the KE context IS wired").isTrue();
      List<String> ids = contentVersionIds();
      assertThat(ids).as("the W5-F baseline minted ContentVersions").isNotEmpty();
      HttpResponse<String> r = get(ctx, PATH_PREFIX + ids.get(0) + "/delivery", contentApi());
      assertThat(r.statusCode()).isEqualTo(404);
      assertThat(r.body()).doesNotContain("deliveryBody");
    }
    // an explicit false is the same as missing
    Map<String, String> off = keProps();
    off.put(ContentVersionDeliveryRouteConfiguration.ENABLED_PROPERTY, "false");
    off.put("kpss.platform.workload.caller-registry-json", registry());
    try (ConfigurableApplicationContext ctx = boot(off)) {
      assertThat(ctx.getBeanNamesForType(ContentVersionDeliveryController.class)).isEmpty();
      assertThat(get(ctx, PATH_PREFIX + contentVersionIds().get(0) + "/delivery", contentApi()).statusCode()).isEqualTo(404);
    }
  }

  // ---- 2. enabled: every baseline ContentVersion ------------------------------------------------------------------

  @Test
  @Order(2)
  void everyBaselineContentVersionIsDeliveredContractValidOrHeld() throws Exception {
    ConfigurableApplicationContext ctx = enabled();
    Map<String, String> storedHashes = pairs("SELECT id::text, content_hash FROM knowledge_engine.content_version");
    Map<String, String> eventHashes =
        pairs("SELECT envelope->'payload'->>'contentVersionId', envelope->'payload'->>'contentHash' FROM knowledge_engine.platform_outbox");
    assertThat(storedHashes).isNotEmpty();
    Set<String> reasons = new TreeSet<>();
    for (DeliveryOutcome.Reason r : DeliveryOutcome.Reason.values()) reasons.add(r.name());
    int delivered = 0;
    int held = 0;
    for (String id : new TreeSet<>(storedHashes.keySet())) {
      HttpResponse<String> r = get(ctx, PATH_PREFIX + id + "/delivery", contentApi());
      assertThat(r.headers().firstValue("cache-control").orElse("")).as(id).contains("no-store");
      if (r.statusCode() == 200) {
        JsonNode response = JSON.readTree(r.body());
        assertThat(DeliveryContract.violations(response, RESPONSE_SCHEMA, RESPONSE_DEF)).as("schema violations of %s", id).isEmpty();
        KeGetContentVersionDeliveryResponse typed = DeliveryContract.deserializeStrict(response, KeGetContentVersionDeliveryResponse.class);
        assertThat(typed.getContentVersionId()).isEqualTo(id);
        assertThat(typed.getDeliveryBody()).isNotNull();
        assertThat(typed.getResolvedBlocks()).isNotNull();
        assertThat(response.get("contentHash").asText()).isEqualTo(storedHashes.get(id));
        assertThat(response.get("contentHash").asText()).as("equals the published event's payload.contentHash").isEqualTo(eventHashes.get(id));
        assertThat(response.get("deliveryHash").asText()).isEqualTo(KeContentHash.sha256Hex(KeCanonicalJson.canonicalize(response.get("deliveryBody"))));
        assertThat(forbiddenKeys(response)).as(id).isEmpty();
        if ("page".equals(response.get("artifactKind").asText())) {
          assertThat(response.get("resolvedBlocks")).isEqualTo(response.get("deliveryBody").get("blocks"));
        } else {
          assertThat(response.get("resolvedBlocks").isArray() && response.get("resolvedBlocks").isEmpty()).isTrue();
        }
        delivered++;
      } else {
        assertThat(r.statusCode()).as("%s: %s", id, r.body()).isEqualTo(422);
        JsonNode error = JSON.readTree(r.body());
        assertThat(error.get("code").asText()).isEqualTo(ContentVersionDeliveryController.NOT_DELIVERABLE);
        assertThat(reasons).contains(error.get("details").get("reason").asText());
        assertThat(r.body()).doesNotContain("deliveryBody");
        held++;
      }
    }
    assertThat(delivered).as("at least one baseline ContentVersion is delivered").isGreaterThanOrEqualTo(1);
    assertThat(delivered + held).isEqualTo(storedHashes.size());
  }

  // ---- 3. the caller allow-list -------------------------------------------------------------------------------------

  @Test
  @Order(3)
  void onlyTheContentApiWorkloadIsAllowed_authorizedBeforeTheIdIsParsed() throws Exception {
    ConfigurableApplicationContext ctx = enabled();
    String id = contentVersionIds().get(0);
    String path = PATH_PREFIX + id + "/delivery";
    assertThat(get(ctx, path, contentApi()).statusCode()).isEqualTo(200);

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
      HttpResponse<String> r = get(ctx, path, headers);
      assertThat(r.statusCode()).as("denied: %s", headers.keySet()).isIn(401, 403);
      assertThat(r.body()).doesNotContain("deliveryBody").doesNotContain(id);
      // authorization comes first: a malformed id is still a denial, never a 400
      assertThat(get(ctx, PATH_PREFIX + "NOT-A-UUID/delivery", headers).statusCode()).as("malformed, %s", headers.keySet()).isIn(401, 403);
    }
    for (Map<String, String> headers : List.of(workload("read-api", READ_API_CREDENTIAL), workload("core", CORE_CREDENTIAL))) {
      assertThat(get(ctx, path, headers).statusCode()).as("a registered non-allowlisted workload").isEqualTo(403);
    }

    assertThat(get(ctx, PATH_PREFIX + "NOT-A-UUID/delivery", contentApi()).statusCode()).isEqualTo(400);
    assertThat(get(ctx, PATH_PREFIX + id.toUpperCase(java.util.Locale.ROOT) + "/delivery", contentApi()).statusCode()).isEqualTo(400);
    HttpResponse<String> unknown = get(ctx, PATH_PREFIX + UUID.randomUUID() + "/delivery", contentApi());
    assertThat(unknown.statusCode()).isEqualTo(404);
    assertThat(JSON.readTree(unknown.body()).get("code").asText()).isEqualTo("NOT_FOUND");
  }

  @Test
  @Order(4)
  void theStage0LegacyPrincipalIsDenied() throws Exception {
    Map<String, String> props = keProps();
    props.put(ContentVersionDeliveryRouteConfiguration.ENABLED_PROPERTY, "true");
    props.put("kpss.platform.workload.legacy-secret", LEGACY_SECRET);
    try (ConfigurableApplicationContext ctx = boot(props)) {
      String path = PATH_PREFIX + contentVersionIds().get(0) + "/delivery";
      assertThat(get(ctx, path, Map.of("x-service-auth", LEGACY_SECRET)).statusCode()).isEqualTo(403);
      assertThat(get(ctx, path, workload(CONTENT_API, LEGACY_SECRET)).statusCode()).as("Stage 0 never verifies the caller id").isEqualTo(403);
      assertThat(get(ctx, path, Map.of("authorization", "Bearer " + LEGACY_SECRET)).statusCode()).isEqualTo(403);
    }
  }

  // ---- 4. byte identity, integrity ----------------------------------------------------------------------------------

  @Test
  @Order(5)
  void twoCallsWithNoInterveningPublishAreByteIdentical() throws Exception {
    ConfigurableApplicationContext ctx = enabled();
    int compared = 0;
    for (String id : contentVersionIds()) {
      HttpResponse<byte[]> first = getBytes(ctx, PATH_PREFIX + id + "/delivery", contentApi());
      if (first.statusCode() != 200) continue;
      HttpResponse<byte[]> second = getBytes(ctx, PATH_PREFIX + id + "/delivery", contentApi());
      assertThat(second.statusCode()).isEqualTo(200);
      assertThat(second.body()).as(id).isEqualTo(first.body());
      compared++;
    }
    assertThat(compared).isGreaterThanOrEqualTo(1);
  }

  @Test
  @Order(6)
  void aTamperedStoredBodyIsAFailClosedIntegrityFailure() throws Exception {
    ConfigurableApplicationContext ctx = enabled();
    // a stored row whose body no longer hashes to its content_hash (the one SQL-inserted row of this IT)
    String sourceId;
    String body;
    String kind;
    String artifactId;
    try (Connection c = admin();
        Statement s = c.createStatement();
        ResultSet rs = s.executeQuery("SELECT id::text, body::text, artifact_kind, artifact_id::text FROM knowledge_engine.content_version ORDER BY id LIMIT 1")) {
      assertThat(rs.next()).isTrue();
      sourceId = rs.getString(1);
      body = rs.getString(2);
      kind = rs.getString(3);
      artifactId = rs.getString(4);
    }
    String tamperedId = UUID.randomUUID().toString();
    try (Connection c = admin();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO knowledge_engine.content_version (id, artifact_kind, artifact_id, publish_sequence, legacy_semver, body,"
                    + " content_hash, origin, published_at, published_at_source)"
                    + " VALUES (?::uuid, ?, ?::uuid, (SELECT max(publish_sequence) + 1 FROM knowledge_engine.content_version WHERE artifact_kind = ? AND artifact_id = ?::uuid),"
                    + " NULL, ?::jsonb, ?, 'LEGACY_SHADOW', now(), 'LEGACY_FACT')")) {
      ps.setString(1, tamperedId);
      ps.setString(2, kind);
      ps.setString(3, artifactId);
      ps.setString(4, kind);
      ps.setString(5, artifactId);
      ps.setString(6, body);
      ps.setString(7, "f".repeat(64));
      ps.executeUpdate();
    }
    assertThat(sourceId).isNotEqualTo(tamperedId);
    HttpResponse<String> r = get(ctx, PATH_PREFIX + tamperedId + "/delivery", contentApi());
    assertThat(r.statusCode()).isEqualTo(500);
    JsonNode error = JSON.readTree(r.body());
    assertThat(error.get("code").asText()).isEqualTo(ContentVersionDeliveryController.INTEGRITY_FAILURE);
    assertThat(r.body()).doesNotContain("deliveryBody").doesNotContain(body);
    assertThat(r.headers().firstValue("cache-control").orElse("")).contains("no-store");
  }

  // ---- 5. switch on without the context ------------------------------------------------------------------------------

  @Test
  @Order(7)
  void theSwitchWithoutTheKnowledgeEngineContextRefusesStartup() {
    Map<String, String> props = baseProps();
    props.put(ContentVersionDeliveryRouteConfiguration.ENABLED_PROPERTY, "true");
    props.put("kpss.platform.workload.caller-registry-json", registry());
    assertThatThrownBy(() -> boot(props).close())
        .hasStackTraceContaining(ContentVersionDeliveryRouteConfiguration.ENABLED_PROPERTY + "=true requires the Knowledge Engine context")
        .satisfies(e -> assertThat(stackText(e)).doesNotContain("jdbc:postgresql"));
  }

  // ---- 6. the Knowledge Engine datastore is down ---------------------------------------------------------------------

  /**
   * A KE datastore outage is a 503 {@code SERVICE_UNAVAILABLE}, never a generic 500: the runtime role can no longer log in
   * and every one of its sessions is terminated, so the reader's read-only transaction cannot even begin (Spring raises
   * {@code CannotCreateTransactionException}, a {@code TransactionException} and NOT a {@code DataAccessException}). The
   * role is restored afterwards and the route answers 200 again.
   */
  @Test
  @Order(8)
  void aKnowledgeEngineDatastoreOutageIsServiceUnavailable() throws Exception {
    ConfigurableApplicationContext ctx = enabled();
    String id = contentVersionIds().get(0);
    String path = PATH_PREFIX + id + "/delivery";
    assertThat(get(ctx, path, contentApi()).statusCode()).as("healthy before the outage").isEqualTo(200);
    try {
      try (Connection c = admin(); Statement s = c.createStatement()) {
        s.execute("ALTER ROLE " + KE_ROLE + " NOLOGIN");
        s.execute("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = '" + KE_ROLE + "'");
      }
      HttpResponse<String> r = get(ctx, path, contentApi());
      assertThat(r.statusCode()).as(r.body()).isEqualTo(503);
      JsonNode error = JSON.readTree(r.body());
      assertThat(error.get("code").asText()).isEqualTo("SERVICE_UNAVAILABLE");
      assertThat(error.get("category").asText()).isEqualTo("UNAVAILABLE");
      assertThat(r.body()).doesNotContain("deliveryBody").doesNotContain("jdbc:postgresql").doesNotContain(KE_ROLE);
    } finally {
      try (Connection c = admin(); Statement s = c.createStatement()) {
        s.execute("ALTER ROLE " + KE_ROLE + " LOGIN");
      }
    }
    assertThat(get(ctx, path, contentApi()).statusCode()).as("recovers once the datastore is back").isEqualTo(200);
  }

  // ---- harness ------------------------------------------------------------------------------------------------------

  private static synchronized ConfigurableApplicationContext enabled() {
    if (enabled == null) {
      Map<String, String> props = keProps();
      props.put(ContentVersionDeliveryRouteConfiguration.ENABLED_PROPERTY, "true");
      props.put("kpss.platform.workload.caller-registry-json", registry());
      enabled = boot(props);
    }
    return enabled;
  }

  static String registry() {
    return "{\"" + CONTENT_API + "\":\"" + CONTENT_API_CREDENTIAL + "\",\"read-api\":\"" + READ_API_CREDENTIAL + "\",\"core\":\"" + CORE_CREDENTIAL + "\"}";
  }

  static Map<String, String> contentApi() {
    return workload(CONTENT_API, CONTENT_API_CREDENTIAL);
  }

  static Map<String, String> workload(String caller, String credential) {
    Map<String, String> headers = new LinkedHashMap<>();
    if (caller != null) headers.put("x-service-caller", caller);
    if (credential != null) headers.put("x-service-auth", credential);
    return headers;
  }

  private static Map<String, String> keProps() {
    Map<String, String> props = baseProps();
    props.put("kpss.platform.knowledgeengine.datasource.jdbc-url", DB.getJdbcUrl());
    props.put("kpss.platform.knowledgeengine.datasource.username", KE_ROLE);
    props.put("kpss.platform.knowledgeengine.datasource.password", KE_PW);
    return props;
  }

  private static Map<String, String> baseProps() {
    return baseProps(DB);
  }

  static Map<String, String> baseProps(PostgreSQLContainer<?> db) {
    Map<String, String> props = new LinkedHashMap<>();
    props.put("spring.datasource.url", db.getJdbcUrl());
    props.put("spring.datasource.username", db.getUsername());
    props.put("spring.datasource.password", db.getPassword());
    props.put("kpss.platform.environment", "test");
    props.put("kpss.platform.auth.jwks-uri", "https://kpss-os.test/.well-known/jwks.json");
    props.put("kpss.platform.auth.issuer", JwksTestFixture.ISSUER);
    props.put("kpss.platform.auth.audience", JwksTestFixture.AUDIENCE);
    return props;
  }

  /** Boots the REAL application ({@link PlatformApplication} + the hermetic JWKS / metric-reader beans). */
  static ConfigurableApplicationContext boot(Map<String, String> props) {
    List<String> args = new ArrayList<>();
    args.add("--server.port=0");
    props.forEach((k, v) -> args.add("--" + k + "=" + v));
    return new SpringApplicationBuilder(PlatformApplication.class, ItBeans.class).run(args.toArray(String[]::new));
  }

  private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

  static HttpResponse<String> get(ConfigurableApplicationContext ctx, String path, Map<String, String> headers) throws Exception {
    return HTTP.send(request(ctx, path, headers), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
  }

  static HttpResponse<byte[]> getBytes(ConfigurableApplicationContext ctx, String path, Map<String, String> headers) throws Exception {
    return HTTP.send(request(ctx, path, headers), HttpResponse.BodyHandlers.ofByteArray());
  }

  private static HttpRequest request(ConfigurableApplicationContext ctx, String path, Map<String, String> headers) {
    String port = ctx.getEnvironment().getProperty("local.server.port");
    HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).timeout(Duration.ofSeconds(30)).GET();
    headers.forEach(b::header);
    return b.build();
  }

  private static Connection admin() throws Exception {
    return DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
  }

  private static List<String> contentVersionIds() throws Exception {
    List<String> out = new ArrayList<>();
    try (Connection c = admin(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery("SELECT id::text FROM knowledge_engine.content_version WHERE origin = 'MIGRATION_BASELINE' ORDER BY id")) {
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

  static List<String> forbiddenKeys(JsonNode node) {
    List<String> hits = new ArrayList<>();
    walk(node, "$", hits);
    return hits;
  }

  private static void walk(JsonNode node, String where, List<String> hits) {
    if (node.isObject()) {
      for (Iterator<Map.Entry<String, JsonNode>> it = node.fields(); it.hasNext(); ) {
        Map.Entry<String, JsonNode> e = it.next();
        if (FORBIDDEN_KEY.matcher(e.getKey()).matches()) hits.add(where + "." + e.getKey());
        walk(e.getValue(), where + "." + e.getKey(), hits);
      }
    } else if (node.isArray()) {
      for (int i = 0; i < node.size(); i++) walk(node.get(i), where + "[" + i + "]", hits);
    }
  }

  private static String stackText(Throwable e) {
    StringBuilder b = new StringBuilder();
    for (Throwable t = e; t != null; t = t.getCause()) b.append(t).append('\n');
    return b.toString();
  }

  @TestConfiguration
  static class ItBeans {
    @Bean
    JWKSource<SecurityContext> testJwkSource() {
      return JWKS.jwkSource();
    }

    @Bean
    InMemoryMetricReader inMemoryMetricReader() {
      return InMemoryMetricReader.create();
    }
  }

  /**
   * The W6-C contract as a check (WAVE6_EXECUTION_BRIEF §4 W6-S "schema validation in Java", shared by the W6-T AppIT):
   * (1) strict Jackson into the generated type ({@code FAIL_ON_UNKNOWN_PROPERTIES}, {@code FAIL_ON_NULL_FOR_PRIMITIVES},
   * wire-value enums); (2) a structural Draft 2020-12 walk of the schema source read from {@code contracts/schema/**} by
   * repo-relative path ({@code $ref} across files, {@code allOf} / {@code anyOf} / {@code oneOf} / {@code not} / {@code
   * if}, {@code required}, {@code properties}, {@code additionalProperties}, {@code type}, {@code const}, {@code enum},
   * {@code pattern}, length / item / numeric bounds, {@code uniqueItems}, {@code format}). An unknown assertion keyword
   * fails the check instead of being ignored. No new library, no Node call (the {@code AccountEventContract} precedent).
   */
  static final class DeliveryContract {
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

    private DeliveryContract() {}

    static Path repoRoot() {
      Path dir = Path.of("").toAbsolutePath();
      while (dir != null && !Files.isDirectory(dir.resolve("contracts/schema/queries"))) dir = dir.getParent();
      assertThat(dir).as("located the repo root").isNotNull();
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

    /** Every violation of {@code instance} against {@code schemaFile#fragment} (empty = valid). */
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
        case "uuid" -> {
          try {
            UUID.fromString(text);
          } catch (RuntimeException e) {
            out.add(path + ": not a uuid");
          }
        }
        default -> {} // other formats are annotations in Draft 2020-12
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

    /** {@code [file, jsonPointer]} of a {@code $ref}. */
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

    /** Generated contract enums carry their wire value and a static {@code fromWire(String)}; Jackson uses it. */
    private static SimpleModule wireEnums() {
      SimpleModule module = new SimpleModule("w6st-wire-enums");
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
