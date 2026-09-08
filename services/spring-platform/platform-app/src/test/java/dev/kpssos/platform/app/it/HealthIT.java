package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;

/** The application boots and both health endpoints are healthy against real PostgreSQL. */
class HealthIT extends AbstractAppIT {

  @Test
  @SuppressWarnings("unchecked")
  void livenessIsHealthy() {
    ResponseEntity<Map> response = rest.getForEntity(url("/health/live"), Map.class);
    assertThat(response.getStatusCode().value()).isEqualTo(200);
    assertThat(response.getBody().get("status")).isEqualTo("ok");
    assertThat(response.getBody().get("runtime")).isEqualTo("spring");
  }

  @Test
  @SuppressWarnings("unchecked")
  void readinessIsHealthyWithDbMigrationAndAuthConfig() {
    ResponseEntity<Map> response = rest.getForEntity(url("/health/ready"), Map.class);
    assertThat(response.getStatusCode().value()).isEqualTo(200);
    assertThat(response.getBody().get("status")).isEqualTo("ok");
    Map<String, Object> checks = (Map<String, Object>) response.getBody().get("checks");
    assertThat(checks).containsKeys("database", "migration", "auth_config");
    assertThat(checks.values()).allSatisfy(v -> assertThat(v.toString()).startsWith("ok"));
  }

  @Test
  @SuppressWarnings("unchecked")
  void readinessNeverLeaksAUrlOrCredential() {
    ResponseEntity<Map> response = rest.getForEntity(url("/health/ready"), Map.class);
    String body = String.valueOf(response.getBody());
    assertThat(body).doesNotContain("jdbc:postgresql");
    assertThat(body).doesNotContain(PostgresSupport.adminPassword());
  }
}
