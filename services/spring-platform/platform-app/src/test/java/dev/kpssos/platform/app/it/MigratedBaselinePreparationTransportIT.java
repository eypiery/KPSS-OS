package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.preparation.BaselineTarget;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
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
 * W4-C — the full application with the Preparation context ENABLED against real PostgreSQL 17 and the REAL committed
 * migrations: {@code GET /v1/internal/preparation/migrated-baseline} end to end through the real servlet stack, the real
 * Stage-1 workload authentication, the real Supabase-style JWT user authentication and the real error envelope.
 *
 * <p>Every learner and Preparation id is synthetic and random; every credential is an obviously synthetic test string.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(MigratedBaselinePreparationTransportIT.ItBeans.class)
class MigratedBaselinePreparationTransportIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;
  private static final String PREPARATION_ROLE = "kpss_preparation_app";
  private static final String PREPARATION_PW = "syn_preparation_transport_pw";
  private static final String READ_API_CREDENTIAL = "synthetic-read-api-credential";
  private static final String OTHER_CREDENTIAL = "synthetic-other-worker-credential";
  private static final String PATH = "/v1/internal/preparation/migrated-baseline";

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_baseline")
          .withUsername("baseline_admin")
          .withPassword("baseline_admin_pw");

  static {
    DB.start();
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        java.sql.Statement s = c.createStatement()) {
      s.execute("DROP ROLE IF EXISTS " + PREPARATION_ROLE);
      s.execute("CREATE ROLE " + PREPARATION_ROLE + " LOGIN PASSWORD '" + PREPARATION_PW + "'");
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
    registry.add("kpss.platform.preparation.datasource.username", () -> PREPARATION_ROLE);
    registry.add("kpss.platform.preparation.datasource.password", () -> PREPARATION_PW);
    registry.add("kpss.platform.auth.jwks-uri", () -> "https://kpss-os.test/.well-known/jwks.json");
    registry.add("kpss.platform.auth.issuer", () -> dev.kpssos.platform.foundation.testsupport.JwksTestFixture.ISSUER);
    registry.add("kpss.platform.auth.audience", () -> dev.kpssos.platform.foundation.testsupport.JwksTestFixture.AUDIENCE);
    registry.add(
        "kpss.platform.workload.caller-registry-json",
        () -> "{\"read-api\":\"" + READ_API_CREDENTIAL + "\",\"other-worker\":\"" + OTHER_CREDENTIAL + "\"}");
  }

  @AfterAll
  static void stop() {
    DB.stop();
  }

  // ---- harness -----------------------------------------------------------------------------------------------------

  private String url(String pathAndQuery) {
    return "http://localhost:" + port + pathAndQuery;
  }

  private static HttpHeaders workload(String caller, String credential) {
    HttpHeaders headers = new HttpHeaders();
    if (caller != null) headers.add("x-service-caller", caller);
    if (credential != null) headers.add("x-service-auth", credential);
    return headers;
  }

  private static HttpHeaders readApi() {
    return workload("read-api", READ_API_CREDENTIAL);
  }

  private ResponseEntity<String> exchange(HttpMethod method, String pathAndQuery, HttpHeaders headers) {
    return rest.exchange(url(pathAndQuery), method, new HttpEntity<>(headers), String.class);
  }

  private ResponseEntity<String> get(String learner, HttpHeaders headers) {
    return exchange(HttpMethod.GET, PATH + "?userId=" + learner, headers);
  }

  private static JsonNode json(ResponseEntity<String> r) throws Exception {
    return JSON.readTree(r.getBody());
  }

  private static void admin(String sql, Object... params) {
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        PreparedStatement ps = c.prepareStatement(sql)) {
      for (int i = 0; i < params.length; i++) ps.setObject(i + 1, params[i]);
      ps.executeUpdate();
    } catch (Exception e) {
      throw new IllegalStateException("seed failed: " + sql, e);
    }
  }

  private static void seedBaseline(UUID user, boolean withMap) {
    UUID id = TARGET.baselinePreparationId(user);
    admin(
        "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, created_at, migrated_at, migrated_from)"
            + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'migration_baseline', now(), now(), ?)",
        id.toString(), user.toString(), TARGET.examVersionId().toString(), TARGET.curriculumVersionId().toString(), TARGET.migratedFrom());
    if (withMap) {
      admin(
          "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, migrated_from, migrated_at) VALUES (?::uuid, ?::uuid, ?, now())",
          user.toString(), id.toString(), TARGET.migratedFrom());
    }
  }

  private static UUID seedUserCreatedAndSelect(UUID user) {
    UUID id = UUID.randomUUID();
    admin(
        "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, created_at)"
            + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'user_created', now())",
        id.toString(), user.toString(), TARGET.examVersionId().toString(), TARGET.curriculumVersionId().toString());
    admin("INSERT INTO preparation.selected_preparation (user_id, preparation_id, updated_at) VALUES (?::uuid, ?::uuid, now())", user.toString(), id.toString());
    return id;
  }

  // ---- the allowlisted Read API workload ---------------------------------------------------------------------------

  @Test
  void theAllowlistedReadApiWorkloadResolvesTheSeededBaselineEndToEnd() throws Exception {
    UUID user = UUID.randomUUID();
    seedBaseline(user, true);

    ResponseEntity<String> r = get(user.toString(), readApi());

    assertThat(r.getStatusCode().value()).isEqualTo(200);
    JsonNode b = json(r);
    assertThat(b.fieldNames()).toIterable().containsExactly("userId", "preparationId", "origin");
    assertThat(b.get("userId").asText()).isEqualTo(user.toString());
    assertThat(b.get("preparationId").asText()).isEqualTo(TARGET.baselinePreparationId(user).toString());
    assertThat(b.get("origin").asText()).isEqualTo("migration_baseline");
    assertThat(r.getHeaders().getCacheControl()).contains("no-store");
  }

  @Test
  void baselineAWithASelectedUserCreatedPreparationBStillResolvesToA() throws Exception {
    UUID user = UUID.randomUUID();
    seedBaseline(user, true);
    UUID selectedB = seedUserCreatedAndSelect(user);

    JsonNode b = json(get(user.toString(), readApi()));

    assertThat(b.get("preparationId").asText()).isEqualTo(TARGET.baselinePreparationId(user).toString());
    assertThat(b.get("preparationId").asText()).isNotEqualTo(selectedB.toString());
  }

  @Test
  void aLearnerWithOnlyAUserCreatedPreparationIsTyped404_andItIsNeverReturned() throws Exception {
    UUID user = UUID.randomUUID();
    UUID userCreated = seedUserCreatedAndSelect(user);

    ResponseEntity<String> r = get(user.toString(), readApi());

    assertThat(r.getStatusCode().value()).isEqualTo(404);
    assertThat(json(r).get("code").asText()).isEqualTo("NO_MIGRATED_BASELINE_PREPARATION");
    assertThat(r.getBody()).doesNotContain(userCreated.toString());
  }

  @Test
  void anUnmigratedLearnerIsTyped404() throws Exception {
    ResponseEntity<String> r = get(UUID.randomUUID().toString(), readApi());
    assertThat(r.getStatusCode().value()).isEqualTo(404);
    JsonNode b = json(r);
    assertThat(b.get("code").asText()).isEqualTo("NO_MIGRATED_BASELINE_PREPARATION");
    assertThat(b.get("category").asText()).isEqualTo("NOT_FOUND");
  }

  @Test
  void aBaselineWithoutItsMapRecordIsTyped409_notA404_andLeaksNothing() throws Exception {
    UUID user = UUID.randomUUID();
    seedBaseline(user, false);

    ResponseEntity<String> r = get(user.toString(), readApi());

    assertThat(r.getStatusCode().value()).isEqualTo(409);
    JsonNode b = json(r);
    assertThat(b.get("code").asText()).isEqualTo("MIGRATION_BASELINE_INTEGRITY_VIOLATION");
    assertThat(b.get("category").asText()).isEqualTo("CONFLICT");
    assertThat(r.getBody()).doesNotContain(TARGET.baselinePreparationId(user).toString()).doesNotContainIgnoringCase("jdbc").doesNotContain(PREPARATION_PW).doesNotContain(PREPARATION_ROLE);
  }

  // ---- everyone else is denied ----------------------------------------------------------------------------------------

  private void assertDenied(ResponseEntity<String> r) {
    assertThat(r.getStatusCode().value()).isEqualTo(403);
    assertThat(r.getBody()).doesNotContain("migration_baseline").doesNotContain("preparationId");
  }

  @Test
  void unauthenticatedEndUserAndOtherWorkloadsAreDenied() {
    UUID user = UUID.randomUUID();
    seedBaseline(user, true);
    String learner = user.toString();

    assertDenied(get(learner, new HttpHeaders())); // unauthenticated
    HttpHeaders endUser = new HttpHeaders();
    endUser.setBearerAuth(AbstractAppIT.JWKS.validToken(user)); // the learner's OWN valid token
    assertDenied(get(learner, endUser));
    HttpHeaders someoneElse = new HttpHeaders();
    someoneElse.setBearerAuth(AbstractAppIT.JWKS.validToken(UUID.randomUUID())); // user B asking for user A
    assertDenied(get(learner, someoneElse));
    assertDenied(get(learner, workload("other-worker", OTHER_CREDENTIAL))); // registered but not allowlisted
    assertDenied(get(learner, workload("read-api", "wrong"))); // wrong credential
    assertDenied(get(learner, workload("read-api", OTHER_CREDENTIAL))); // crossed credential
    assertDenied(get(learner, workload(null, READ_API_CREDENTIAL))); // credential without a caller id
    HttpHeaders bearerSecret = new HttpHeaders();
    bearerSecret.setBearerAuth(READ_API_CREDENTIAL); // a workload secret as a bearer is not a workload credential
    assertDenied(get(learner, bearerSecret));
  }

  @Test
  void aMalformedUserIdIsA400_forTheAllowlistedCaller_andA403_forEveryoneElse() throws Exception {
    for (String bad : List.of("not-a-uuid", "1-1-1-1-1", "")) {
      assertThat(get(bad, readApi()).getStatusCode().value()).as(bad).isEqualTo(400);
      assertDenied(get(bad, new HttpHeaders()));
    }
    ResponseEntity<String> missing = exchange(HttpMethod.GET, PATH, readApi());
    assertThat(missing.getStatusCode().value()).isEqualTo(400);
    assertThat(json(missing).get("category").asText()).isEqualTo("VALIDATION");
  }

  @Test
  void noOtherHeaderOrParameterChangesTheAnswer() throws Exception {
    UUID user = UUID.randomUUID();
    seedBaseline(user, true);
    HttpHeaders hostile = readApi();
    hostile.add("x-user-id", UUID.randomUUID().toString());
    hostile.add("x-preparation-id", UUID.randomUUID().toString());

    ResponseEntity<String> r = exchange(HttpMethod.GET, PATH + "?userId=" + user + "&preparationId=" + UUID.randomUUID() + "&selected=true", hostile);

    assertThat(r.getStatusCode().value()).isEqualTo(200);
    assertThat(json(r).get("preparationId").asText()).isEqualTo(TARGET.baselinePreparationId(user).toString());
  }

  // ---- ONE read route, nothing else ----------------------------------------------------------------------------------

  @Test
  void onlyGetSucceeds_andNoCreateSelectOrListRouteExists() {
    UUID user = UUID.randomUUID();
    seedBaseline(user, true);
    for (HttpMethod method : List.of(HttpMethod.POST, HttpMethod.PUT, HttpMethod.DELETE)) {
      ResponseEntity<String> r = exchange(method, PATH + "?userId=" + user, readApi());
      assertThat(r.getStatusCode().is2xxSuccessful()).as(method.name()).isFalse();
      assertThat(r.getBody() == null ? "" : r.getBody()).doesNotContain(TARGET.baselinePreparationId(user).toString());
    }
    for (String path :
        List.of(
            "/v1/internal/preparation",
            "/v1/internal/preparations",
            "/v1/internal/preparation/select",
            "/v1/internal/preparation/list",
            "/v1/internal/preparation/create",
            "/v1/preparations",
            "/preparations",
            "/preparation",
            "/selected-preparation")) {
      for (HttpMethod method : List.of(HttpMethod.GET, HttpMethod.POST)) {
        ResponseEntity<String> r = exchange(method, path + "?userId=" + user, readApi());
        assertThat(r.getStatusCode().value()).as(method + " " + path).isEqualTo(404);
      }
    }
    // Wave 3 gap S3 added /v1/internal/preparation/selected (BFF workload + a delegated user ONLY). Since W3-OWN-4 (decided
    // 2026-11-11 by delegated owner authority) the contract binds that transport, so this context — Preparation wired, no
    // kill-switch property — HAS the route. The Read API workload is still refused there (403 for GET, never a 2xx for
    // any verb) and nothing leaks; the kill switch removing it is proven by SelectedPreparationKillSwitchIT.
    ResponseEntity<String> selectedGet = exchange(HttpMethod.GET, "/v1/internal/preparation/selected", readApi());
    assertThat(selectedGet.getStatusCode().value()).as("GET selected route as the Read API workload").isEqualTo(403);
    for (HttpMethod method : List.of(HttpMethod.GET, HttpMethod.POST)) {
      ResponseEntity<String> selected = exchange(method, "/v1/internal/preparation/selected?userId=" + user, readApi());
      assertThat(selected.getStatusCode().is2xxSuccessful()).as(method + " selected route as the Read API workload").isFalse();
      assertThat(selected.getBody() == null ? "" : selected.getBody()).doesNotContain(TARGET.baselinePreparationId(user).toString());
    }
  }

  @Test
  void readinessAndLivenessAreUnaffectedByTheRoute() {
    assertThat(rest.getForEntity(url("/health/live"), String.class).getStatusCode().value()).isEqualTo(200);
    assertThat(rest.getForEntity(url("/health/ready"), String.class).getStatusCode().value()).isEqualTo(200);
  }

  @TestConfiguration
  static class ItBeans {
    @Bean
    com.nimbusds.jose.jwk.source.JWKSource<com.nimbusds.jose.proc.SecurityContext> testJwkSource() {
      return AbstractAppIT.JWKS.jwkSource();
    }
  }
}
