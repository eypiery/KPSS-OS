package dev.kpssos.platform.foundation.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

/**
 * Spring Stage-1 workload identity matrix (M9.5). Independent JVM implementation against
 * the same contract as the Node {@code service-auth.ts}. Synthetic secrets only.
 */
class WorkloadAuthenticatorTest {

  private static final String REGISTRY = "{\"caller-a\":\"secret-a\",\"caller-b\":\"secret-b\"}";

  private WorkloadAuthenticator stage1() {
    ServiceAuthPolicy policy =
        ServiceAuthPolicy.from(new FoundationProperties.Workload(REGISTRY, null), "TEST_REGISTRY");
    return new WorkloadAuthenticator(policy);
  }

  private static MockHttpServletRequest req(String caller, String secret) {
    MockHttpServletRequest request = new MockHttpServletRequest();
    if (caller != null) {
      request.addHeader(WorkloadAuthenticator.SERVICE_CALLER_HEADER, caller);
    }
    if (secret != null) {
      request.addHeader(WorkloadAuthenticator.SERVICE_AUTH_HEADER, secret);
    }
    return request;
  }

  @Test
  void correctPairSucceeds() {
    Optional<ServicePrincipal> principal = stage1().authenticate(req("caller-a", "secret-a"));
    assertThat(principal).isPresent();
    assertThat(principal.get().callerId()).isEqualTo("caller-a");
  }

  @Test
  void missingCallerRejects() {
    assertThat(stage1().authenticate(req(null, "secret-a"))).isEmpty();
  }

  @Test
  void unknownCallerRejects() {
    assertThat(stage1().authenticate(req("caller-z", "secret-a"))).isEmpty();
  }

  @Test
  void wrongSecretRejects() {
    assertThat(stage1().authenticate(req("caller-a", "not-the-secret"))).isEmpty();
  }

  @Test
  void aCredentialAsBRejects() {
    assertThat(stage1().authenticate(req("caller-b", "secret-a"))).isEmpty();
  }

  @Test
  void bCredentialAsARejects() {
    assertThat(stage1().authenticate(req("caller-a", "secret-b"))).isEmpty();
  }

  @Test
  void strictRegistryRejectsALegacyBearerCredential() {
    // A Stage-0 style Authorization: Bearer <secret> with NO x-service-caller header.
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.addHeader("authorization", "Bearer secret-a");
    assertThat(stage1().authenticate(request)).isEmpty();
  }

  @Test
  void strictRegistryRejectsBareServiceAuthWithoutCaller() {
    assertThat(stage1().authenticate(req(null, "secret-a"))).isEmpty();
  }

  @Test
  void requireThrowsForbiddenWithoutLeakingWhichPartFailed() {
    assertThatThrownBy(() -> stage1().require(req("caller-a", "wrong")))
        .isInstanceOf(ForbiddenException.class)
        .satisfies(
            e -> {
              assertThat(e.getMessage()).doesNotContain("secret");
              assertThat(e.getMessage()).doesNotContain("caller-a");
            });
  }

  @Test
  void unavailablePolicyRejectsEverything() {
    WorkloadAuthenticator authenticator =
        new WorkloadAuthenticator(ServiceAuthPolicy.from(new FoundationProperties.Workload(null, null), "X"));
    assertThat(authenticator.authenticate(req("caller-a", "secret-a"))).isEmpty();
    assertThatThrownBy(() -> authenticator.require(req("caller-a", "secret-a")))
        .isInstanceOf(ForbiddenException.class);
  }

  @Test
  void registryPresenceDisablesLegacySecretEvenWhenBothConfigured() {
    ServiceAuthPolicy policy =
        ServiceAuthPolicy.from(new FoundationProperties.Workload(REGISTRY, "universal-legacy-secret"), "X");
    assertThat(policy).isInstanceOf(ServiceAuthPolicy.Stage1.class);
    WorkloadAuthenticator authenticator = new WorkloadAuthenticator(policy);
    MockHttpServletRequest request = new MockHttpServletRequest();
    request.addHeader("authorization", "Bearer universal-legacy-secret");
    assertThat(authenticator.authenticate(request)).isEmpty();
  }
}
