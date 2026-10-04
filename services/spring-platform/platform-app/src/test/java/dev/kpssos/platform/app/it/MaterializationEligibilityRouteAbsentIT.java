package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;

/**
 * W4-G — the materialization-eligibility route exists ONLY when the Account Lifecycle context is wired. In the shared
 * application context (no {@code kpss.platform.account.datasource.jdbc-url}) it is an ordinary 404, even for an
 * authenticated workload — a deployment that does not run Account Lifecycle exposes no trace of it, and there is no
 * in-memory or fallback answer in its place.
 */
class MaterializationEligibilityRouteAbsentIT extends AbstractAppIT {

  @Test
  void withoutTheAccountLifecycleContextTheRouteDoesNotExist() {
    HttpHeaders headers = new HttpHeaders();
    headers.add("x-service-caller", "caller-a"); // a registered, authenticated workload in this context
    headers.add("x-service-auth", "secret-a");

    ResponseEntity<String> response =
        rest.exchange(url("/v1/internal/account-lifecycle/materialization-eligibility?userId=" + UUID.randomUUID()), HttpMethod.GET, new HttpEntity<>(headers), String.class);

    assertThat(response.getStatusCode().value()).isEqualTo(404);
    assertThat(response.getBody()).doesNotContain("eligible").doesNotContain("MATERIALIZATION_NOT_ELIGIBLE").doesNotContain("MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED");
  }

  @Test
  void theReadApiCallerGetsTheSame404_thereIsNoRouteToBeAllowedOn() {
    HttpHeaders headers = new HttpHeaders();
    headers.add("x-service-caller", "read-api");
    headers.add("x-service-auth", "not-registered-here");

    ResponseEntity<String> response =
        rest.exchange(url("/v1/internal/account-lifecycle/materialization-eligibility?userId=" + UUID.randomUUID()), HttpMethod.GET, new HttpEntity<>(headers), String.class);

    assertThat(response.getStatusCode().value()).isEqualTo(404);
  }
}
