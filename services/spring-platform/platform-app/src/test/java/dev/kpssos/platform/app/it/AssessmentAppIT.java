package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.assessment.AssessmentReadinessCheck;
import dev.kpssos.platform.assessment.AssessmentRuntimePrivilegeGuard;
import dev.kpssos.platform.assessment.AssessmentSchema;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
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
 * The full application with the Assessment context ENABLED — runtime, grader and backfill pools — against real
 * PostgreSQL 17, mirroring {@code LearningAppIT} (WAVE9_EXECUTION_BRIEF §4 W9-A):
 *
 * <ul>
 *   <li>the app boots with the Assessment context wired alongside the foundation only; V021 is applied by the startup
 *       migration and all THREE least-privilege guards pass against the real roles;
 *   <li>an over-privileged role fails its guard (fail closed);
 *   <li>{@code /health/ready} includes an {@code assessment} check; DB up -> green; DB paused -> readiness 503 with
 *       liveness still 200; recovers; health output never leaks a URL, a credential or a role name;
 *   <li>with every switch off, no pinning consumer and no backfill is wired, and no Assessment route answers.
 * </ul>
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(AssessmentAppIT.ItBeans.class)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class AssessmentAppIT {

  private static final String RT = AssessmentSchema.RUNTIME_ROLE;
  private static final String GR = AssessmentSchema.GRADER_ROLE;
  private static final String BF = AssessmentSchema.BACKFILL_ROLE;
  private static final String RT_PW = "syn_assessment_it_rt_pw"; // synthetic — never a real secret
  private static final String GR_PW = "syn_assessment_it_gr_pw"; // synthetic — never a real secret
  private static final String BF_PW = "syn_assessment_it_bf_pw"; // synthetic — never a real secret

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_asm")
          .withUsername("asm_admin")
          .withPassword("asm_admin_pw");

  static {
    DB.start();
    // the three roles exist BEFORE the migrations run, so V021's conditional grants provision them
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      for (String[] role : new String[][] {{RT, RT_PW}, {GR, GR_PW}, {BF, BF_PW}}) {
        s.execute("DROP ROLE IF EXISTS " + role[0]);
        s.execute("CREATE ROLE " + role[0] + " LOGIN PASSWORD '" + role[1] + "'");
      }
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the assessment roles", e);
    }
  }

  @LocalServerPort int port;
  @Autowired TestRestTemplate rest;
  @Autowired InMemoryMetricReader metricReader;
  @Autowired ApplicationContext context;

  @Autowired
  @Qualifier("assessmentRuntimePrivilegeGuard")
  AssessmentRuntimePrivilegeGuard runtimeGuard;

  @Autowired
  @Qualifier("assessmentGraderPrivilegeGuard")
  AssessmentRuntimePrivilegeGuard graderGuard;

  @Autowired
  @Qualifier("assessmentBackfillPrivilegeGuard")
  AssessmentRuntimePrivilegeGuard backfillGuard;

  @Autowired
  @Qualifier("assessmentDataSource")
  ContextBoundDataSource assessmentDataSource;

  @Autowired
  @Qualifier("assessmentGradingDataSource")
  ContextBoundDataSource assessmentGradingDataSource;

  @Autowired
  @Qualifier("assessmentBackfillDataSource")
  ContextBoundDataSource assessmentBackfillDataSource;

  @DynamicPropertySource
  static void props(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", DB::getJdbcUrl);
    registry.add("spring.datasource.username", DB::getUsername);
    registry.add("spring.datasource.password", DB::getPassword);
    registry.add("spring.datasource.hikari.connection-timeout", () -> "2000");
    registry.add("spring.datasource.hikari.validation-timeout", () -> "1500");
    registry.add("kpss.platform.assessment.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.assessment.datasource.username", () -> RT);
    registry.add("kpss.platform.assessment.datasource.password", () -> RT_PW);
    registry.add("kpss.platform.assessment.grading-datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.assessment.grading-datasource.username", () -> GR);
    registry.add("kpss.platform.assessment.grading-datasource.password", () -> GR_PW);
    registry.add("kpss.platform.assessment.backfill-datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.assessment.backfill-datasource.username", () -> BF);
    registry.add("kpss.platform.assessment.backfill-datasource.password", () -> BF_PW);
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

  private static void admin(String sql) {
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      s.execute(sql);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  @Test
  @Order(1)
  void theAppBootsReadinessIsUpAndTheThreeGuardsPass() {
    assertThat(status("/health/live")).isEqualTo(200);
    assertThat(status("/health/ready")).isEqualTo(200);
    Map<String, Object> checks = readyChecks();
    assertThat(checks).containsKey(AssessmentReadinessCheck.NAME);
    assertThat(checks.get(AssessmentReadinessCheck.NAME).toString()).startsWith("ok");

    // the guards already ran at startup (the context would not have booted otherwise); they still pass now
    assertThat(context.getBeanNamesForType(AssessmentRuntimePrivilegeGuard.class)).hasSize(3);
    assertThat(runtimeGuard.boundary()).isEqualTo(AssessmentRuntimePrivilegeGuard.Boundary.RUNTIME);
    assertThat(graderGuard.boundary()).isEqualTo(AssessmentRuntimePrivilegeGuard.Boundary.GRADER);
    assertThat(backfillGuard.boundary()).isEqualTo(AssessmentRuntimePrivilegeGuard.Boundary.BACKFILL);
    runtimeGuard.enforce();
    graderGuard.enforce();
    backfillGuard.enforce();

    assertThat(assessmentDataSource.role()).isEqualTo(RT);
    assertThat(assessmentGradingDataSource.role()).isEqualTo(GR);
    assertThat(assessmentBackfillDataSource.role()).isEqualTo(BF);
    for (ContextBoundDataSource pool : new ContextBoundDataSource[] {assessmentDataSource, assessmentGradingDataSource, assessmentBackfillDataSource}) {
      assertThat(pool.schema()).isEqualTo(AssessmentSchema.CANONICAL);
    }
    assertThat(assessmentDataSource.jdbc().sql("SELECT count(*)::int FROM pg_tables WHERE schemaname = 'assessment'")
            .query(Integer.class)
            .single())
        .as("V021 applied by the startup migration")
        .isEqualTo(AssessmentSchema.TABLES.size());
    assertThat(context.getBean("assessmentOutboxStore")).isInstanceOf(OutboxStore.class);
  }

  @Test
  @Order(2)
  void anOverPrivilegedRoleFailsItsGuard() {
    admin("GRANT SELECT ON assessment.grading_key TO " + RT);
    try {
      assertThatThrownBy(runtimeGuard::enforce).isInstanceOf(PlatformConfigurationException.class);
    } finally {
      admin("REVOKE SELECT ON assessment.grading_key FROM " + RT);
    }
    admin("GRANT SELECT ON assessment.attempt TO " + GR);
    try {
      assertThatThrownBy(graderGuard::enforce).isInstanceOf(PlatformConfigurationException.class);
    } finally {
      admin("REVOKE SELECT ON assessment.attempt FROM " + GR);
    }
    admin("GRANT INSERT ON assessment.attempt TO " + BF);
    try {
      assertThatThrownBy(backfillGuard::enforce).isInstanceOf(PlatformConfigurationException.class);
    } finally {
      admin("REVOKE INSERT ON assessment.attempt FROM " + BF);
    }
    runtimeGuard.enforce();
    graderGuard.enforce();
    backfillGuard.enforce();
  }

  @Test
  @Order(3)
  void withEverySwitchOffNoConsumerNoBackfillAndNoRouteIsWired() {
    for (String name : context.getBeanDefinitionNames()) {
      String type = context.getBean(name).getClass().getName();
      assertThat(type)
          .as("pinning and backfill are off by default (T4)")
          .doesNotStartWith("dev.kpssos.platform.assessment.pinning.")
          .doesNotStartWith("dev.kpssos.platform.assessment.backfill.")
          .doesNotStartWith("dev.kpssos.platform.app.assessment.snapshot.")
          .doesNotStartWith("dev.kpssos.platform.app.assessment.backfill.")
          .doesNotStartWith("dev.kpssos.platform.app.assessment.transport.");
    }
    assertThat(status("/v1/internal/assessment/attempts")).isIn(401, 403, 404, 405);
    assertThat(status("/v1/internal/assessment/results")).isIn(401, 403, 404);
  }

  @Test
  @Order(4)
  void healthNeverLeaksTheUrlCredentialOrRoleAndTheProbeMetricIsBounded() {
    String body = rest.getForEntity("http://localhost:" + port + "/health/ready", String.class).getBody();
    assertThat(body).doesNotContain(DB.getJdbcUrl()).doesNotContain(RT_PW).doesNotContain(RT).doesNotContain(GR).doesNotContain(BF);
    for (int i = 0; i < 3; i++) {
      status("/health/ready");
    }
    boolean found = false;
    for (io.opentelemetry.sdk.metrics.data.MetricData metric : metricReader.collectAllMetrics()) {
      if (!metric.getName().equals("assessment.persistence.probe")) {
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
    assertThat(found).as("assessment.persistence.probe is exported via the foundation OTel SDK").isTrue();
  }

  @Test
  @Order(5)
  void readinessFailsWhenTheAssessmentDatastoreIsDownAndRecovers() {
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
