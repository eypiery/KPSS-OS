package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;

/**
 * W4-C — the migrated-baseline route exists ONLY when the Preparation context is wired. In the shared application context
 * (no {@code kpss.platform.preparation.datasource.jdbc-url}) it is an ordinary 404, even for an authenticated workload —
 * a deployment that does not run Preparation exposes no trace of it.
 */
class MigratedBaselineRouteAbsentIT extends AbstractAppIT {

  @Test
  void withoutThePreparationContextTheRouteDoesNotExist() {
    HttpHeaders headers = new HttpHeaders();
    headers.add("x-service-caller", "caller-a"); // a registered, authenticated workload in this context
    headers.add("x-service-auth", "secret-a");

    ResponseEntity<String> response =
        rest.exchange(url("/v1/internal/preparation/migrated-baseline?userId=" + UUID.randomUUID()), HttpMethod.GET, new HttpEntity<>(headers), String.class);

    assertThat(response.getStatusCode().value()).isEqualTo(404);
    assertThat(response.getBody()).doesNotContain("migration_baseline").doesNotContain("NO_MIGRATED_BASELINE_PREPARATION");
  }
}
