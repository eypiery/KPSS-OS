package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.app.PlatformApplication;
import io.opentelemetry.sdk.metrics.data.MetricData;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * The full application with the Preparation context ENABLED, against real PostgreSQL 17 — mirrors
 * {@code ExamCatalogAppIT}'s discipline for Wave 3 W3-D.
 *
 * <ul>
 *   <li>the app boots cleanly with a FOURTH business bounded context wired alongside the
 *       foundation (Account Lifecycle / Curriculum Registry / Exam Catalog are NOT configured in
 *       this test — proving Preparation does not require any of them);
 *   <li>{@code /health/ready} includes a {@code preparation} check; DB up -> green;
 *   <li>the Preparation DB unavailable -> readiness 503, liveness still 200; recovers;
 *   <li>the persistence probe is observed through the existing foundation OpenTelemetry SDK with a
 *       bounded {@code outcome} label only;
 *   <li>the least-privilege startup guard passes against the real migrated schema and role;
 *   <li>no public preparation route exists (no production authority, no BFF cutover).
 * </ul>
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(PreparationAppIT.ItBeans.class)
class PreparationAppIT {

  private static final String PREPARATION_ROLE = "kpss_preparation_app";
  private static final String PREPARATION_PW = "syn_preparation_it_pw";

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_prep")
          .withUsername("prep_admin")
          .withPassword("prep_admin_pw");

  static {
    DB.start();
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      s.execute("DROP ROLE IF EXISTS " + PREPARATION_ROLE);
      s.execute("CREATE ROLE " + PREPARATION_ROLE + " LOGIN PASSWORD '" + PREPARATION_PW + "'");
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the preparation runtime role", e);
    }
  }

  @LocalServerPort int port;
  @Autowired TestRestTemplate rest;
  @Autowired InMemoryMetricReader metricReader;

  @DynamicPropertySource
  static void props(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", DB::getJdbcUrl);
    registry.add("spring.datasource.username", DB::getUsername);
    registry.add("spring.datasource.password", DB::getPassword);
    registry.add("spring.datasource.hikari.connection-timeout", () -> "2000");
    registry.add("spring.datasource.hikari.validation-timeout", () -> "1500");
    registry.add("kpss.platform.preparation.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.preparation.datasource.username", () -> PREPARATION_ROLE);
    registry.add("kpss.platform.preparation.datasource.password", () -> PREPARATION_PW);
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
  void theAppBootsWithThePreparationContextAndReadinessIncludesIt() {
    assertThat(status("/health/live")).isEqualTo(200);
    assertThat(status("/health/ready")).isEqualTo(200);
    Map<String, Object> checks = readyChecks();
    assertThat(checks).containsKeys("database", "migration", "auth_config", "preparation");
    assertThat(checks.get("preparation").toString()).startsWith("ok");
  }

  @Test
  void healthOutputNeverLeaksAUrlOrCredential() {
    String body = String.valueOf(rest.getForEntity("http://localhost:" + port + "/health/ready", Map.class).getBody());
    assertThat(body).doesNotContain("jdbc:postgresql");
    assertThat(body).doesNotContain(DB.getPassword());
    assertThat(body).doesNotContain(PREPARATION_PW);
    assertThat(body).doesNotContain(PREPARATION_ROLE);
  }

  @Test
  void noPublicPreparationCommandRouteExists() {
    for (String path : new String[] {"/preparation", "/preparations", "/preparations/select", "/v1/preparations", "/preparations/baseline", "/selected-preparation", "/preparation/migrate"}) {
      assertThat(status(path)).as("preparation command route %s must not exist", path).isEqualTo(404);
    }
  }

  @Test
  void livenessStaysHealthyWhileReadinessFollowsThePreparationDatabase() {
    assertThat(status("/health/ready")).isEqualTo(200);

    DB.getDockerClient().pauseContainerCmd(DB.getContainerId()).exec();
    try {
      assertThat(status("/health/live")).as("liveness must not follow the DB").isEqualTo(200);
      assertThat(status("/health/ready")).as("readiness must go 503 when the preparation DB is unusable").isEqualTo(503);
      assertThat(readyChecks().get("preparation").toString()).startsWith("down");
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
    assertThat(ready).as("readiness recovers once the preparation DB is back").isEqualTo(200);
  }

  @Test
  void thePersistenceProbeIsObservedThroughOtelWithOnlyABoundedOutcomeLabel() {
    for (int i = 0; i < 3; i++) {
      status("/health/ready");
    }
    boolean found = false;
    for (MetricData metric : metricReader.collectAllMetrics()) {
      if (!metric.getName().equals("preparation.persistence.probe")) {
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
    assertThat(found).as("preparation.persistence.probe metric is exported via the foundation OTel SDK").isTrue();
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
