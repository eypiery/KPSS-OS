package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.KeConceptUsabilityFailureCode;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.knowledgeengine.KnowledgeEngineBackfillRunner;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineRepository;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityQueryService;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityUnavailableException;
import dev.kpssos.platform.knowledgeengine.query.PostgresConceptUsabilityReadModel;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityPort;
import dev.kpssos.platform.questionbank.application.QuestionBankAuthoringService;
import io.opentelemetry.sdk.metrics.data.MetricData;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * The full application with the Knowledge Engine context ENABLED, against real PostgreSQL 17 —
 * mirrors {@code PreparationAppIT}'s discipline for Wave 5 W5-A.
 *
 * <ul>
 *   <li>the app boots cleanly with the Knowledge Engine wired alongside the foundation (no other
 *       business context is configured here — proving the Knowledge Engine requires none of them);
 *   <li>{@code /health/ready} includes a {@code knowledge_engine} check; DB up -> green;
 *   <li>the Knowledge Engine DB unavailable -> readiness 503, liveness still 200; recovers;
 *   <li>the persistence probe is observed through the foundation OpenTelemetry SDK with a bounded
 *       {@code outcome} label only;
 *   <li>the least-privilege startup guard passes against the real migrated schema and role;
 *   <li>health output never leaks a URL, a credential or the role name;
 *   <li>no public Knowledge Engine route exists (Core stays the authoring authority);
 *   <li>W5-W: the concept usability query is wired on the runtime pool and answers SHADOW_NOT_READY
 *       while no backfill has completed; the operator backfill is NOT wired on this normal boot even
 *       though its DataSource keys are configured (no switch -> no bean, no pool); no Question Bank
 *       composition bean exists while the Question Bank is off.
 * </ul>
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(KnowledgeEngineAppIT.ItBeans.class)
class KnowledgeEngineAppIT {

  private static final String KE_ROLE = "kpss_knowledge_engine_app";
  private static final String KE_PW = "syn_knowledge_engine_it_pw"; // synthetic — never a real secret

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_ke")
          .withUsername("ke_admin")
          .withPassword("ke_admin_pw");

  static {
    DB.start();
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      s.execute("DROP ROLE IF EXISTS " + KE_ROLE);
      s.execute("CREATE ROLE " + KE_ROLE + " LOGIN PASSWORD '" + KE_PW + "'");
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the knowledge engine runtime role", e);
    }
  }

  @LocalServerPort int port;
  @Autowired TestRestTemplate rest;
  @Autowired InMemoryMetricReader metricReader;
  @Autowired KnowledgeEngineRepository knowledgeEngineRepository;
  @Autowired ApplicationContext context;

  @DynamicPropertySource
  static void props(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", DB::getJdbcUrl);
    registry.add("spring.datasource.username", DB::getUsername);
    registry.add("spring.datasource.password", DB::getPassword);
    registry.add("spring.datasource.hikari.connection-timeout", () -> "2000");
    registry.add("spring.datasource.hikari.validation-timeout", () -> "1500");
    registry.add("kpss.platform.knowledgeengine.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.knowledgeengine.datasource.username", () -> KE_ROLE);
    registry.add("kpss.platform.knowledgeengine.datasource.password", () -> KE_PW);
    // W5-W: the backfill DataSource keys alone must wire nothing (the operator switch is absent)
    registry.add("kpss.platform.knowledgeengine.backfill.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.knowledgeengine.backfill.datasource.username", () -> "kpss_knowledge_engine_backfill");
    registry.add("kpss.platform.knowledgeengine.backfill.datasource.password", () -> "syn_never_used_pw");
    registry.add("kpss.platform.knowledgeengine.backfill.run-key", () -> "w5w-never-run");
    registry.add("kpss.platform.auth.jwks-uri", () -> "https://kpss-os.test/jwks.json");
    registry.add("kpss.platform.auth.issuer", () -> "https://kpss-os.test/auth/v1");
  }

  @AfterAll
  static void stop() {
    try {
      DB.getDockerClient().unpauseContainerCmd(DB.getContainerId()).exec();
    } catch (RuntimeException ignored) {
      // already running
    }
    DB.stop();
  }

  private int status(String path) {
    return rest.getForEntity("http://localhost:" + port + path, Map.class).getStatusCode().value();
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> readyChecks() {
    return (Map<String, Object>) rest.getForEntity("http://localhost:" + port + "/health/ready", Map.class).getBody().get("checks");
  }

  @Test
  void theAppBootsWithTheKnowledgeEngineContextAndReadinessIncludesIt() {
    assertThat(status("/health/live")).isEqualTo(200);
    assertThat(status("/health/ready")).isEqualTo(200);
    Map<String, Object> checks = readyChecks();
    assertThat(checks).containsKeys("database", "migration", "auth_config", "knowledge_engine");
    assertThat(checks.get("knowledge_engine").toString()).startsWith("ok");
    // the thin repository seam is wired against the real, empty, migrated schema
    assertThat(knowledgeEngineRepository.countRows("content_version")).isZero();
    assertThat(knowledgeEngineRepository.countRows("concept")).isZero();
  }

  @Test
  void healthOutputNeverLeaksAUrlOrCredential() {
    String body = String.valueOf(rest.getForEntity("http://localhost:" + port + "/health/ready", Map.class).getBody());
    assertThat(body).doesNotContain("jdbc:postgresql");
    assertThat(body).doesNotContain(DB.getPassword());
    assertThat(body).doesNotContain(KE_PW);
    assertThat(body).doesNotContain(KE_ROLE);
  }

  @Test
  void noPublicKnowledgeEngineRouteExists() {
    for (String path :
        new String[] {
          "/knowledge-engine", "/knowledge-engine/concepts", "/v1/knowledge-engine", "/v1/internal/knowledge-engine/snapshot",
          "/concepts", "/content-versions", "/knowledge_engine"
        }) {
      assertThat(status(path)).as("knowledge engine route %s must not exist", path).isEqualTo(404);
    }
  }

  @Test
  void livenessStaysHealthyWhileReadinessFollowsTheKnowledgeEngineDatabase() {
    assertThat(status("/health/ready")).isEqualTo(200);

    DB.getDockerClient().pauseContainerCmd(DB.getContainerId()).exec();
    try {
      assertThat(status("/health/live")).as("liveness must not follow the DB").isEqualTo(200);
      assertThat(status("/health/ready")).as("readiness must go 503 when the knowledge engine DB is unusable").isEqualTo(503);
      assertThat(readyChecks().get("knowledge_engine").toString()).startsWith("down");
    } finally {
      DB.getDockerClient().unpauseContainerCmd(DB.getContainerId()).exec();
    }

    int ready = 0;
    for (int i = 0; i < 20 && ready != 200; i++) {
      ready = status("/health/ready");
      if (ready != 200) {
        sleep();
      }
    }
    assertThat(ready).as("readiness recovers once the knowledge engine DB is back").isEqualTo(200);
  }

  @Test
  void thePersistenceProbeIsObservedThroughOtelWithOnlyABoundedOutcomeLabel() {
    for (int i = 0; i < 3; i++) {
      status("/health/ready");
    }
    boolean found = false;
    for (MetricData metric : metricReader.collectAllMetrics()) {
      if (!metric.getName().equals("knowledge_engine.persistence.probe")) {
        continue;
      }
      found = true;
      metric
          .getLongSumData()
          .getPoints()
          .forEach(
              point -> {
                assertThat(point.getAttributes().size()).isEqualTo(1);
                String outcome = point.getAttributes().get(io.opentelemetry.api.common.AttributeKey.stringKey("outcome"));
                assertThat(outcome).isIn("ok", "unreachable");
              });
    }
    assertThat(found).as("knowledge_engine.persistence.probe metric is exported via the foundation OTel SDK").isTrue();
  }

  @Test
  void theConceptUsabilityQueryIsWiredOnTheRuntimePoolAndFailsClosedUntilABackfillCompletes() {
    assertThat(context.getBeanNamesForType(PostgresConceptUsabilityReadModel.class)).containsExactly("knowledgeEngineConceptUsabilityReadModel");
    assertThat(context.getBeanNamesForType(ConceptUsabilityQueryService.class)).containsExactly("knowledgeEngineConceptUsabilityQueryService");
    KeGetConceptUsabilityRequest request = new KeGetConceptUsabilityRequest();
    request.setConceptIds(List.of("00000000-0000-4000-8000-0000000c0001"));
    // the real read model against the real, empty, migrated schema: no completed backfill -> SHADOW_NOT_READY, never UNKNOWN
    assertThatThrownBy(() -> context.getBean(ConceptUsabilityQueryService.class).getConceptUsability(request))
        .isInstanceOfSatisfying(
            ConceptUsabilityUnavailableException.class, e -> assertThat(e.failureCode()).isEqualTo(KeConceptUsabilityFailureCode.SHADOWNOTREADY));
  }

  @Test
  void theOperatorBackfillIsNeverWiredOnANormalBoot() {
    assertThat(context.getBeanNamesForType(AuthoringBackfillService.class)).isEmpty();
    assertThat(context.getBeanNamesForType(KnowledgeEngineBackfillRunner.class)).isEmpty();
    assertThat(context.containsBean("knowledgeEngineBackfillDataSource")).isFalse();
    // exactly one context pool exists: the Knowledge Engine runtime pool
    assertThat(context.getBeanNamesForType(ContextBoundDataSource.class)).containsExactly("knowledgeEngineDataSource");
  }

  @Test
  void noQuestionBankCompositionBeanExistsWhileTheQuestionBankIsOff() {
    assertThat(context.getBeanNamesForType(QuestionBankAuthoringService.class)).isEmpty();
    assertThat(context.getBeanNamesForType(ConceptUsabilityPort.class)).isEmpty();
  }

  private static void sleep() {
    try {
      Thread.sleep(250);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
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
