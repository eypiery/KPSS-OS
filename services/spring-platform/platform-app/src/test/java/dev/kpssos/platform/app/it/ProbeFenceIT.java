package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.probe.AuthProbeController;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * §M9.6 R4 — a {@code production} artifact discloses NO probe surface even when the probe
 * flag is explicitly {@code true}. The controller is not a bean and {@code /probe/*} is
 * unroutable (404). Boots the real application with a DEDICATED migration credential so the
 * production-shaped startup does not fail closed for an unrelated reason (§M9.6 R3).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(ProbeFenceIT.Beans.class)
class ProbeFenceIT {

  private static final String DB_NAME = "probe_fence_prod";
  private static final JwksTestFixture JWKS = new JwksTestFixture();
  private static final String DB_URL;

  static {
    DB_URL = PostgresSupport.createDatabase(DB_NAME);
  }

  @LocalServerPort int port;

  @org.springframework.beans.factory.annotation.Autowired TestRestTemplate rest;

  @org.springframework.beans.factory.annotation.Autowired ApplicationContext context;

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", () -> DB_URL);
    registry.add("spring.datasource.username", PostgresSupport::adminUser);
    registry.add("spring.datasource.password", PostgresSupport::adminPassword);
    // A production artifact — NOT on the non-production allowlist.
    registry.add("kpss.platform.environment", () -> "production");
    // Explicitly ON — the fence must still refuse to expose the probe.
    registry.add("kpss.platform.probe.auth-probe-enabled", () -> "true");
    // Dedicated migration credential so production + run-on-startup=true does not fail closed
    // (§M9.6 R3B). Here the container admin IS the schema owner.
    registry.add("kpss.platform.migration.database.jdbc-url", () -> DB_URL);
    registry.add("kpss.platform.migration.database.username", PostgresSupport::adminUser);
    registry.add("kpss.platform.migration.database.password", PostgresSupport::adminPassword);
    registry.add("kpss.platform.auth.jwks-uri", () -> "https://kpss-os.test/.well-known/jwks.json");
    registry.add("kpss.platform.auth.issuer", () -> JwksTestFixture.ISSUER);
    registry.add("kpss.platform.auth.audience", () -> JwksTestFixture.AUDIENCE);
  }

  @Test
  void theAuthProbeControllerIsNotEvenABeanInProduction() {
    assertThat(context.getBeanNamesForType(AuthProbeController.class)).isEmpty();
  }

  @Test
  void probeRoutesAreUnreachableInProduction() {
    // Indistinguishable from any other route that simply does not exist — a plain 404.
    int control =
        rest.getForEntity("http://localhost:" + port + "/definitely/not/a/route", Map.class)
            .getStatusCode()
            .value();
    assertThat(control).isEqualTo(404);

    for (String path : new String[] {"/probe/whoami", "/probe/internal/ping", "/probe/idempotent", "/probe/errors/internal"}) {
      int status = rest.getForEntity("http://localhost:" + port + path, Map.class).getStatusCode().value();
      assertThat(status).as(path).isEqualTo(404);
    }
  }

  @Test
  void theApplicationItselfIsHealthyWithADedicatedMigrationCredential() {
    assertThat(rest.getForEntity("http://localhost:" + port + "/health/live", Map.class).getStatusCode().value())
        .isEqualTo(200);
    assertThat(rest.getForEntity("http://localhost:" + port + "/health/ready", Map.class).getStatusCode().value())
        .isEqualTo(200);
  }

  @TestConfiguration
  static class Beans {
    @Bean
    JWKSource<SecurityContext> testJwkSource() {
      return JWKS.jwkSource();
    }
  }
}
