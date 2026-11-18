package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.learning.LearningPersistenceProbe;
import dev.kpssos.platform.learning.LearningProperties;
import dev.kpssos.platform.learning.LearningReadinessCheck;
import dev.kpssos.platform.learning.LearningRuntimePrivilegeGuard;
import dev.kpssos.platform.learning.LearningSchema;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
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
 * The full application with the Learning context ENABLED, against real PostgreSQL 17 — mirrors {@code
 * QuestionBankAppIT}'s discipline for Wave 7 W7-A (WAVE7_EXECUTION_BRIEF §4 W7-A):
 *
 * <ul>
 *   <li>the app boots with the Learning context wired alongside the foundation only (no other business context is
 *       configured — Learning requires none of them at provisioning level);
 *   <li>V019 is applied by the startup migration and the least-privilege runtime guard passes against the real role;
 *   <li>{@code /health/ready} includes a {@code learning} check; DB up -> green; DB paused -> readiness 503 with liveness
 *       still 200; recovers;
 *   <li>health output never leaks a URL, a credential or the role name;
 *   <li>only the provisioning beans exist: no store, backfill or consumer bean (T3), and no Learning route.
 * </ul>
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(LearningAppIT.ItBeans.class)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class LearningAppIT {

  private static final String LEARNING_ROLE = LearningSchema.RUNTIME_ROLE;
  private static final String LEARNING_PW = "syn_learning_it_pw"; // synthetic — never a real secret

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_lrn")
          .withUsername("lrn_admin")
          .withPassword("lrn_admin_pw");

  static {
    DB.start();
    // the runtime role exists BEFORE the migrations run, so V019's conditional grants provision it
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      s.execute("DROP ROLE IF EXISTS " + LEARNING_ROLE);
      s.execute("CREATE ROLE " + LEARNING_ROLE + " LOGIN PASSWORD '" + LEARNING_PW + "'");
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the learning role", e);
    }
  }

  @LocalServerPort int port;
  @Autowired TestRestTemplate rest;
  @Autowired InMemoryMetricReader metricReader;
  @Autowired ApplicationContext context;
  @Autowired LearningRuntimePrivilegeGuard guard;

  @Autowired
  @Qualifier("learningDataSource")
  ContextBoundDataSource learningDataSource;

  @DynamicPropertySource
  static void props(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", DB::getJdbcUrl);
    registry.add("spring.datasource.username", DB::getUsername);
    registry.add("spring.datasource.password", DB::getPassword);
    registry.add("spring.datasource.hikari.connection-timeout", () -> "2000");
    registry.add("spring.datasource.hikari.validation-timeout", () -> "1500");
    registry.add("kpss.platform.learning.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.learning.datasource.username", () -> LEARNING_ROLE);
    registry.add("kpss.platform.learning.datasource.password", () -> LEARNING_PW);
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
  @Order(1)
  void theAppBootsWithTheLearningContextReadinessIsUpAndTheGuardPasses() {
    assertThat(status("/health/live")).isEqualTo(200);
    assertThat(status("/health/ready")).isEqualTo(200);
    Map<String, Object> checks = readyChecks();
    assertThat(checks).containsKey(LearningReadinessCheck.NAME);
    assertThat(checks.get(LearningReadinessCheck.NAME).toString()).startsWith("ok");

    // the guard already ran at startup (the context would not have booted otherwise); it still passes now
    assertThat(guard.boundary()).isEqualTo(LearningRuntimePrivilegeGuard.Boundary.RUNTIME);
    guard.enforce();
    assertThat(learningDataSource.role()).isEqualTo(LEARNING_ROLE);
    assertThat(learningDataSource.schema()).isEqualTo(LearningSchema.CANONICAL);
    assertThat(learningDataSource.jdbc().sql("SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'learning'")
            .query(Integer.class)
            .single())
        .as("V019 applied by the startup migration")
        .isEqualTo(LearningSchema.TABLES.size());
  }

  @Test
  @Order(2)
  void onlyTheProvisioningBeansExistAndNoLearningRouteIsBound() {
    assertThat(context.getBeanNamesForType(LearningProperties.class)).hasSize(1);
    assertThat(context.getBeanNamesForType(LearningPersistenceProbe.class)).hasSize(1);
    assertThat(context.getBeanNamesForType(LearningReadinessCheck.class)).hasSize(1);
    assertThat(context.getBeanNamesForType(LearningRuntimePrivilegeGuard.class)).hasSize(1);
    for (String name : context.getBeanDefinitionNames()) {
      Object bean = context.getBean(name);
      String type = bean.getClass().getName();
      if (type.startsWith("dev.kpssos.platform.learning.")) {
        assertThat(type)
            .as("W7-A wires no store / backfill / consumer bean (T3)")
            .isIn(
                "dev.kpssos.platform.learning.LearningModule",
                "dev.kpssos.platform.learning.LearningProperties",
                "dev.kpssos.platform.learning.LearningRuntimePrivilegeGuard",
                "dev.kpssos.platform.learning.LearningPersistenceProbe",
                "dev.kpssos.platform.learning.LearningReadinessCheck");
      }
    }
    assertThat(status("/v1/internal/learning")).isIn(401, 403, 404);
  }

  @Test
  @Order(3)
  void healthNeverLeaksTheUrlCredentialOrRoleAndTheProbeMetricIsBounded() {
    String body = rest.getForEntity("http://localhost:" + port + "/health/ready", String.class).getBody();
    assertThat(body).doesNotContain(DB.getJdbcUrl()).doesNotContain(LEARNING_PW).doesNotContain(LEARNING_ROLE);
    for (int i = 0; i < 3; i++) {
      status("/health/ready");
    }
    boolean found = false;
    for (io.opentelemetry.sdk.metrics.data.MetricData metric : metricReader.collectAllMetrics()) {
      if (!metric.getName().equals("learning.persistence.probe")) {
        continue;
      }
      found = true;
      metric
          .getLongSumData()
          .getPoints()
          .forEach(
              point -> {
                assertThat(point.getAttributes().size()).isEqualTo(1);
                assertThat(point.getAttributes().get(io.opentelemetry.api.common.AttributeKey.stringKey("outcome"))).isIn("ok", "unreachable");
              });
    }
    assertThat(found).as("learning.persistence.probe is exported via the foundation OTel SDK").isTrue();
  }

  @Test
  @Order(4)
  void readinessFailsWhenTheLearningDatastoreIsDownAndRecovers() {
    DB.getDockerClient().pauseContainerCmd(DB.getContainerId()).exec();
    try {
      assertThat(status("/health/live")).isEqualTo(200);
      assertThat(status("/health/ready")).isEqualTo(503);
    } finally {
      DB.getDockerClient().unpauseContainerCmd(DB.getContainerId()).exec();
    }
    for (int i = 0; i < 30 && status("/health/ready") != 200; i++) {
      try {
        Thread.sleep(500);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        break;
      }
    }
    assertThat(status("/health/ready")).isEqualTo(200);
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
