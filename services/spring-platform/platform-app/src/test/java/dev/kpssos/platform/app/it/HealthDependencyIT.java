package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.app.PlatformApplication;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * Readiness depends on the DB; liveness does not (§DP27). Uses a DEDICATED container that
 * the test can pause / unpause to simulate a dependency outage and recovery.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
class HealthDependencyIT {

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_dep")
          .withUsername("dep_admin")
          .withPassword("dep_pw");

  static {
    DB.start();
  }

  @LocalServerPort int port;
  @org.springframework.beans.factory.annotation.Autowired TestRestTemplate rest;

  @DynamicPropertySource
  static void props(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", DB::getJdbcUrl);
    registry.add("spring.datasource.username", DB::getUsername);
    registry.add("spring.datasource.password", DB::getPassword);
    registry.add("spring.datasource.hikari.connection-timeout", () -> "2000");
    registry.add("spring.datasource.hikari.validation-timeout", () -> "1500");
    registry.add("kpss.platform.auth.jwks-uri", () -> "https://kpss-os.test/jwks.json");
    registry.add("kpss.platform.auth.issuer", () -> "https://kpss-os.test/auth/v1");
  }

  @AfterAll
  static void stop() {
    if (DB.getDockerClient() != null) {
      try {
        DB.getDockerClient().unpauseContainerCmd(DB.getContainerId()).exec();
      } catch (RuntimeException ignored) {
        // already running
      }
    }
    DB.stop();
  }

  private int status(String path) {
    return rest.getForEntity("http://localhost:" + port + path, Map.class).getStatusCode().value();
  }

  @Test
  void livenessStaysHealthyWhileReadinessFollowsTheDatabase() {
    assertThat(status("/health/live")).isEqualTo(200);
    assertThat(status("/health/ready")).isEqualTo(200);

    // Dependency outage.
    DB.getDockerClient().pauseContainerCmd(DB.getContainerId()).exec();
    try {
      assertThat(status("/health/live")).as("liveness must not follow the DB").isEqualTo(200);
      assertThat(status("/health/ready")).as("readiness must go 503 when the DB is unusable").isEqualTo(503);
    } finally {
      DB.getDockerClient().unpauseContainerCmd(DB.getContainerId()).exec();
    }

    // Recovery.
    int ready = 0;
    for (int i = 0; i < 20 && ready != 200; i++) {
      ready = status("/health/ready");
      if (ready != 200) {
        sleep();
      }
    }
    assertThat(ready).as("readiness recovers once the DB is back").isEqualTo(200);
  }

  private static void sleep() {
    try {
      Thread.sleep(250);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }
}
