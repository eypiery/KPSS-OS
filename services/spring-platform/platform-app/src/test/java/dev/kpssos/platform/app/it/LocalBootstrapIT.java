package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.bootstrap.HttpLegacyLearnerSource;
import dev.kpssos.platform.app.bootstrap.LocalBootstrapCommand;
import dev.kpssos.platform.app.bootstrap.LocalBootstrapReport;
import dev.kpssos.platform.app.bootstrap.LocalBootstrapRunner;
import dev.kpssos.platform.preparation.BaselineMigrationResult;
import dev.kpssos.platform.preparation.BaselineMigrationService;
import dev.kpssos.platform.preparation.BaselineTarget;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * Wave 3 gaps S1 + S2, end to end against real PostgreSQL 17 and the REAL committed migrations: the full application
 * with Curriculum Registry, Exam Catalog and Preparation wired and the LOCAL bootstrap enabled in a non-production
 * environment. The legacy learner-state owners are a hermetic in-process HTTP stub speaking the
 * {@code migration.getLegacyLearnerStateEvidence} v1 contract (synthetic learners only).
 *
 * <ul>
 *   <li>the bootstrap ran at startup and reported CLEAN; running the command again yields the same clean result and
 *       creates nothing new;
 *   <li>exactly one migrated baseline per learner with state, none for an account without state;
 *   <li>the selected pointer resolves through the fenced selected-Preparation route (BFF workload + delegated user);
 *   <li>an interrupted run resumes from its committed checkpoint cursor.
 * </ul>
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(LocalBootstrapIT.ItBeans.class)
class LocalBootstrapIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String PW = "syn_bootstrap_it_pw";
  private static final String PLATFORM_CREDENTIAL = "synthetic-bootstrap-platform-credential";
  private static final String CORE_CREDENTIAL = "synthetic-bootstrap-core-credential";
  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;

  /** Learners WITH legacy state (synthetic), in uuid order, across the three owners. */
  private static final List<String> LEARNERS =
      List.of(
          "00000000-0000-4000-8000-0000000b0001",
          "00000000-0000-4000-8000-0000000b0002",
          "00000000-0000-4000-8000-0000000b0003",
          "00000000-0000-4000-8000-0000000b0004",
          "00000000-0000-4000-8000-0000000b0005");

  /** An account that exists (e.g. a profile) but holds NO learner state — it must never get a baseline. */
  private static final String STATELESS_ACCOUNT = "00000000-0000-4000-8000-0000000b0099";

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_bootstrap")
          .withUsername("bootstrap_admin")
          .withPassword("bootstrap_admin_pw");

  private static final OwnerStub OWNERS;

  static {
    DB.start();
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      for (String role : new String[] {"kpss_curriculum_registry_app", "kpss_exam_catalog_app", "kpss_preparation_app"}) {
        s.execute("DROP ROLE IF EXISTS " + role);
        s.execute("CREATE ROLE " + role + " LOGIN PASSWORD '" + PW + "'");
      }
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the context runtime roles", e);
    }
    try {
      OWNERS = new OwnerStub();
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
    OWNERS.put("progress", LEARNERS.get(0), "USER_TOPIC_PROGRESS", "STUDY_SESSIONS");
    OWNERS.put("progress", LEARNERS.get(2), "SR_ITEMS");
    OWNERS.put("planner", LEARNERS.get(1), "PROGRAM_DAYS", "TASKS");
    OWNERS.put("planner", LEARNERS.get(2), "TASKS");
    OWNERS.put("assessment", LEARNERS.get(3), "EXAMS");
    OWNERS.put("progress", LEARNERS.get(4), "WRONG_ANSWERS");
    OWNERS.put("assessment", LEARNERS.get(4), "EXAMS", "EXAM_TOPIC_RESULTS");
  }

  @LocalServerPort int port;
  @Autowired TestRestTemplate rest;
  @Autowired LocalBootstrapCommand command;
  @Autowired LocalBootstrapRunner runner;
  @Autowired BaselineMigrationService baselineMigrationService;
  @Autowired HttpLegacyLearnerSource learnerSource;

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
    // the selected route is an explicit opt-in until the contract transport is bound (W3-OWN-4)
    registry.add("kpss.platform.preparation.selected-route.enabled", () -> "true");
    registry.add("kpss.platform.auth.jwks-uri", () -> "https://kpss-os.test/.well-known/jwks.json");
    registry.add("kpss.platform.auth.issuer", () -> dev.kpssos.platform.foundation.testsupport.JwksTestFixture.ISSUER);
    registry.add("kpss.platform.auth.audience", () -> dev.kpssos.platform.foundation.testsupport.JwksTestFixture.AUDIENCE);
    registry.add("kpss.platform.workload.caller-registry-json", () -> "{\"core\":\"" + CORE_CREDENTIAL + "\"}");
    registry.add("kpss.platform.bootstrap.local.enabled", () -> "true");
    registry.add("kpss.platform.bootstrap.local.batch-size", () -> "2");
    registry.add("kpss.platform.bootstrap.local.learner-source.progress-base-url", OWNERS::baseUrl);
    registry.add("kpss.platform.bootstrap.local.learner-source.planner-base-url", OWNERS::baseUrl);
    registry.add("kpss.platform.bootstrap.local.learner-source.exams-base-url", OWNERS::baseUrl);
    registry.add("kpss.platform.bootstrap.local.learner-source.credential", () -> PLATFORM_CREDENTIAL);
  }

  @AfterAll
  static void stop() {
    OWNERS.close();
    DB.stop();
  }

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

  @Test
  void theStartupRunWasCleanAndASecondRunIsTheSameCleanNoOp() {
    LocalBootstrapReport first = runner.lastReport();
    assertThat(first).as("the bootstrap ran at startup").isNotNull();
    assertThat(first.clean()).as(String.join("\n", first.lines())).isTrue();
    assertThat(first.curriculumReconciliation().isNodeForNodeMatch()).isTrue();
    assertThat(first.examReconciliation().isExactMatch()).isTrue();
    assertThat(first.preparationReconciliation().confirmedLearners()).isEqualTo(LEARNERS.size());
    assertThat(first.preparationReconciliation().migratedBaselineCount()).isEqualTo(LEARNERS.size());

    LocalBootstrapReport second = command.run("local-bootstrap-rerun");

    assertThat(second.clean()).as(String.join("\n", second.lines())).isTrue();
    assertThat(second.curriculumVersionId()).isEqualTo(first.curriculumVersionId());
    assertThat(second.examVersionId()).isEqualTo(first.examVersionId());
    assertThat(second.baselineMigration().created()).isZero();
    assertThat(second.preparationReconciliation().migratedBaselineCount()).isEqualTo(LEARNERS.size());
    assertThat(query("SELECT count(*) AS n FROM curriculum_registry.curriculum_version").get(0).get("n")).isEqualTo(1L);
    assertThat(query("SELECT count(*) AS n FROM exam_catalog.exam_version").get(0).get("n")).isEqualTo(1L);
    assertThat(String.join("\n", second.lines())).doesNotContain(LEARNERS.get(0)).doesNotContain(PLATFORM_CREDENTIAL);
  }

  @Test
  void exactlyOneBaselinePerLearnerWithState_andNoneForAnAccountWithoutState() {
    for (String learner : LEARNERS) {
      List<Map<String, Object>> rows =
          query("SELECT id::text AS id FROM preparation.preparation WHERE user_id = ?::uuid AND origin = 'migration_baseline'", learner);
      assertThat(rows).as(learner).hasSize(1);
      assertThat(rows.get(0).get("id")).isEqualTo(TARGET.baselinePreparationId(UUID.fromString(learner)).toString());
    }
    assertThat(query("SELECT count(*) AS n FROM preparation.preparation WHERE user_id = ?::uuid", STATELESS_ACCOUNT).get(0).get("n"))
        .isEqualTo(0L);
    assertThat(query("SELECT count(*) AS n FROM preparation.preparation WHERE origin = 'migration_baseline'").get(0).get("n"))
        .isEqualTo((long) LEARNERS.size());
  }

  @Test
  void theSelectedPointerResolvesThroughTheFencedRoute_forTheDelegatedUserOnly() throws Exception {
    String learner = LEARNERS.get(2);
    HttpHeaders headers = new HttpHeaders();
    headers.add("x-service-caller", "core");
    headers.add("x-service-auth", CORE_CREDENTIAL);
    headers.setBearerAuth(AbstractAppIT.JWKS.validToken(UUID.fromString(learner)));

    ResponseEntity<String> r =
        rest.exchange("http://localhost:" + port + "/v1/internal/preparation/selected", HttpMethod.GET, new HttpEntity<>(headers), String.class);

    assertThat(r.getStatusCode().value()).isEqualTo(200);
    JsonNode p = JSON.readTree(r.getBody()).get("preparation");
    assertThat(p.get("userId").asText()).isEqualTo(learner);
    assertThat(p.get("id").asText()).isEqualTo(TARGET.baselinePreparationId(UUID.fromString(learner)).toString());
    assertThat(p.get("origin").asText()).isEqualTo("migration_baseline");
    assertThat(p.get("examVersionId").asText()).isEqualTo(TARGET.examVersionId().toString());
    assertThat(p.get("curriculumVersionId").asText()).isEqualTo(TARGET.curriculumVersionId().toString());

    HttpHeaders stateless = new HttpHeaders();
    stateless.addAll(headers);
    stateless.setBearerAuth(AbstractAppIT.JWKS.validToken(UUID.fromString(STATELESS_ACCOUNT)));
    ResponseEntity<String> none =
        rest.exchange("http://localhost:" + port + "/v1/internal/preparation/selected", HttpMethod.GET, new HttpEntity<>(stateless), String.class);
    assertThat(none.getStatusCode().value()).isEqualTo(404);
    assertThat(JSON.readTree(none.getBody()).get("code").asText()).isEqualTo("NO_SELECTED_PREPARATION");
  }

  @Test
  void anInterruptedRunResumesFromItsCommittedCheckpointCursor() {
    // the startup run completed; a new run rescans from the start and is stopped after ONE batch of one learner
    BaselineMigrationResult interrupted = baselineMigrationService.run(learnerSource, 1, 1);
    assertThat(interrupted.completed()).isFalse();
    assertThat(interrupted.lastUserId()).isEqualTo(UUID.fromString(LEARNERS.get(0)));

    OWNERS.clearSeen();
    BaselineMigrationResult resumed = baselineMigrationService.run(learnerSource, 1);
    assertThat(resumed.completed()).isTrue();
    assertThat(resumed.created()).as("every learner was already migrated").isZero();
    assertThat(resumed.learnersProcessed()).isEqualTo(LEARNERS.size() - 1);
    assertThat(OWNERS.firstAfterUserId()).as("the first request after the restart starts AFTER the checkpoint").isEqualTo(LEARNERS.get(0));
  }

  @TestConfiguration
  static class ItBeans {
    @Bean
    com.nimbusds.jose.jwk.source.JWKSource<com.nimbusds.jose.proc.SecurityContext> testJwkSource() {
      return AbstractAppIT.JWKS.jwkSource();
    }
  }

  /** A minimal contract-speaking stub of the three owners (the full stub with overrides lives in the unit suite). */
  static final class OwnerStub implements AutoCloseable {
    private final com.sun.net.httpserver.HttpServer server;
    private final Map<String, TreeMap<String, List<String>>> model = new LinkedHashMap<>();
    private final List<String> afterParams = Collections.synchronizedList(new ArrayList<>());

    OwnerStub() throws IOException {
      server = com.sun.net.httpserver.HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      for (HttpLegacyLearnerSource.Owner owner : HttpLegacyLearnerSource.Owner.values()) {
        model.put(owner.wire(), new TreeMap<>());
        server.createContext(owner.path(), exchange -> {
          String caller = exchange.getRequestHeaders().getFirst("x-service-caller");
          String credential = exchange.getRequestHeaders().getFirst("x-service-auth");
          if (!"platform-preparation".equals(caller) || !PLATFORM_CREDENTIAL.equals(credential)) {
            respond(exchange, 403, "{}");
            return;
          }
          Map<String, String> q = new LinkedHashMap<>();
          String raw = exchange.getRequestURI().getRawQuery();
          if (raw != null) {
            for (String pair : raw.split("&")) {
              String[] kv = pair.split("=", 2);
              q.put(kv[0], kv.length > 1 ? java.net.URLDecoder.decode(kv[1], StandardCharsets.UTF_8) : "");
            }
          }
          afterParams.add(q.getOrDefault("afterUserId", ""));
          int limit = Integer.parseInt(q.getOrDefault("limit", "500"));
          TreeMap<String, List<String>> rows = model.get(owner.wire());
          Map<String, List<String>> tail = q.containsKey("afterUserId") ? rows.tailMap(q.get("afterUserId"), false) : rows;
          List<Map<String, Object>> learners = new ArrayList<>();
          for (Map.Entry<String, List<String>> e : tail.entrySet()) {
            if (learners.size() == limit) break;
            learners.add(Map.of("userId", e.getKey(), "datasets", e.getValue()));
          }
          Map<String, Object> body = new LinkedHashMap<>();
          body.put("owner", owner.wire());
          body.put("learners", learners);
          body.put("nextAfterUserId", learners.size() == limit ? learners.get(learners.size() - 1).get("userId") : null);
          respond(exchange, 200, JSON.writeValueAsString(body));
        });
      }
      server.start();
    }

    void put(String owner, String userId, String... datasets) {
      model.get(owner).put(userId, List.of(datasets));
    }

    String baseUrl() {
      return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    void clearSeen() {
      afterParams.clear();
    }

    String firstAfterUserId() {
      synchronized (afterParams) {
        return afterParams.isEmpty() ? null : afterParams.get(0);
      }
    }

    private static void respond(com.sun.net.httpserver.HttpExchange exchange, int status, String body) throws IOException {
      byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
      exchange.getResponseHeaders().add("content-type", "application/json");
      exchange.sendResponseHeaders(status, bytes.length);
      try (OutputStream out = exchange.getResponseBody()) {
        out.write(bytes);
      }
    }

    @Override
    public void close() {
      server.stop(0);
    }
  }
}
