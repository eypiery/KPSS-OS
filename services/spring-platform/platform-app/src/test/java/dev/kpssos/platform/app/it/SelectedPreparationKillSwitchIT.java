package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.app.PlatformApplication;
import java.sql.Connection;
import java.sql.DriverManager;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * W3-OWN-4 (decided 2026-11-11 by delegated owner authority) binds {@code GET /v1/internal/preparation/selected} and turns
 * it on by default. The flag {@code kpss.platform.preparation.selected-route.enabled} survives only as an operator kill
 * switch: with it explicitly {@code false} the route does not exist at all — an ordinary 404 for every verb, even for the
 * allowlisted BFF workload with a valid delegated user token. Every credential is an obviously synthetic test string.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(SelectedPreparationKillSwitchIT.ItBeans.class)
class SelectedPreparationKillSwitchIT {

  private static final String ROLE = "kpss_preparation_app";
  private static final String PW = "syn_selected_killswitch_pw";
  private static final String CORE_CREDENTIAL = "synthetic-core-bff-credential";
  private static final String PATH = "/v1/internal/preparation/selected";

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_selected_off")
          .withUsername("selected_off_admin")
          .withPassword("selected_off_admin_pw");

  static {
    DB.start();
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        java.sql.Statement s = c.createStatement()) {
      s.execute("DROP ROLE IF EXISTS " + ROLE);
      s.execute("CREATE ROLE " + ROLE + " LOGIN PASSWORD '" + PW + "'");
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the preparation runtime role", e);
    }
  }

  @LocalServerPort int port;
  @Autowired TestRestTemplate rest;

  @DynamicPropertySource
  static void props(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", DB::getJdbcUrl);
    registry.add("spring.datasource.username", DB::getUsername);
    registry.add("spring.datasource.password", DB::getPassword);
    registry.add("kpss.platform.environment", () -> "test");
    registry.add("kpss.platform.preparation.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.preparation.datasource.username", () -> ROLE);
    registry.add("kpss.platform.preparation.datasource.password", () -> PW);
    registry.add("kpss.platform.preparation.selected-route.enabled", () -> "false"); // the operator kill switch
    registry.add("kpss.platform.auth.jwks-uri", () -> "https://kpss-os.test/.well-known/jwks.json");
    registry.add("kpss.platform.auth.issuer", () -> dev.kpssos.platform.foundation.testsupport.JwksTestFixture.ISSUER);
    registry.add("kpss.platform.auth.audience", () -> dev.kpssos.platform.foundation.testsupport.JwksTestFixture.AUDIENCE);
    registry.add("kpss.platform.workload.caller-registry-json", () -> "{\"core\":\"" + CORE_CREDENTIAL + "\"}");
  }

  @AfterAll
  static void stop() {
    DB.stop();
  }

  @Test
  void withTheKillSwitchOffTheRouteDoesNotExist_evenForTheBffWorkloadAndADelegatedUser() {
    HttpHeaders headers = new HttpHeaders();
    headers.add("x-service-caller", "core");
    headers.add("x-service-auth", CORE_CREDENTIAL);
    headers.setBearerAuth(AbstractAppIT.JWKS.validToken(UUID.randomUUID()));
    for (HttpMethod method : List.of(HttpMethod.GET, HttpMethod.POST)) {
      ResponseEntity<String> r =
          rest.exchange("http://localhost:" + port + PATH, method, new HttpEntity<>(null, headers), String.class);
      assertThat(r.getStatusCode().value()).as(method + " with the kill switch off").isEqualTo(404);
    }
  }

  @Test
  void theRestOfTheApplicationIsUnaffected() {
    assertThat(rest.getForEntity("http://localhost:" + port + "/health/live", String.class).getStatusCode().value()).isEqualTo(200);
  }

  @TestConfiguration
  static class ItBeans {
    @Bean
    com.nimbusds.jose.jwk.source.JWKSource<com.nimbusds.jose.proc.SecurityContext> testJwkSource() {
      return AbstractAppIT.JWKS.jwkSource();
    }
  }
}
