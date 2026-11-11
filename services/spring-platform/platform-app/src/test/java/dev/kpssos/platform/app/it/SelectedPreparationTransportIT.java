package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.preparation.BaselineTarget;
import java.nio.file.Files;
import java.nio.file.Path;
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
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * Wave 3 gap S3 — {@code GET /v1/internal/preparation/selected} end to end through the real servlet stack, the real
 * Stage-1 workload authentication and the real JWT verification, against real PostgreSQL 17 and the committed
 * migrations: the deny matrix, cross-user fail-closed, the exactly-empty request, the typed 404, and wire parity with the
 * W3-F golden vectors. Every id is synthetic; every credential an obviously synthetic test string.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(SelectedPreparationTransportIT.ItBeans.class)
class SelectedPreparationTransportIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;
  private static final String ROLE = "kpss_preparation_app";
  private static final String PW = "syn_selected_transport_pw";
  private static final String CORE_CREDENTIAL = "synthetic-core-bff-credential";
  private static final String READ_API_CREDENTIAL = "synthetic-read-api-credential";
  private static final String PATH = "/v1/internal/preparation/selected";

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_selected")
          .withUsername("selected_admin")
          .withPassword("selected_admin_pw");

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
    // the route is an explicit opt-in until the contract transport is bound (W3-OWN-4)
    registry.add("kpss.platform.preparation.selected-route.enabled", () -> "true");
    registry.add("kpss.platform.auth.jwks-uri", () -> "https://kpss-os.test/.well-known/jwks.json");
    registry.add("kpss.platform.auth.issuer", () -> dev.kpssos.platform.foundation.testsupport.JwksTestFixture.ISSUER);
    registry.add("kpss.platform.auth.audience", () -> dev.kpssos.platform.foundation.testsupport.JwksTestFixture.AUDIENCE);
    registry.add(
        "kpss.platform.workload.caller-registry-json",
        () -> "{\"core\":\"" + CORE_CREDENTIAL + "\",\"read-api\":\"" + READ_API_CREDENTIAL + "\"}");
  }

  @AfterAll
  static void stop() {
    DB.stop();
  }

  // ---- harness ------------------------------------------------------------------------------------------------------

  private ResponseEntity<String> call(HttpMethod method, String pathAndQuery, HttpHeaders headers, String body) {
    return rest.exchange("http://localhost:" + port + pathAndQuery, method, new HttpEntity<>(body, headers), String.class);
  }

  private ResponseEntity<String> get(HttpHeaders headers) {
    return call(HttpMethod.GET, PATH, headers, null);
  }

  private static HttpHeaders workload(String caller, String credential) {
    HttpHeaders h = new HttpHeaders();
    if (caller != null) h.add("x-service-caller", caller);
    if (credential != null) h.add("x-service-auth", credential);
    return h;
  }

  private static HttpHeaders bffFor(UUID user) {
    HttpHeaders h = workload("core", CORE_CREDENTIAL);
    h.setBearerAuth(AbstractAppIT.JWKS.validToken(user));
    return h;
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

  private static UUID seedSelected(UUID user, String origin, String createdAt) {
    UUID id = UUID.randomUUID();
    if ("migration_baseline".equals(origin)) {
      id = TARGET.baselinePreparationId(user);
      admin(
          "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, created_at, migrated_at, migrated_from)"
              + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'migration_baseline', ?::timestamptz, now(), ?)",
          id.toString(), user.toString(), TARGET.examVersionId().toString(), TARGET.curriculumVersionId().toString(), createdAt, TARGET.migratedFrom());
      admin(
          "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, migrated_from, migrated_at) VALUES (?::uuid, ?::uuid, ?, now())",
          user.toString(), id.toString(), TARGET.migratedFrom());
    } else {
      admin(
          "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, created_at)"
              + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'user_created', ?::timestamptz)",
          id.toString(), user.toString(), TARGET.examVersionId().toString(), TARGET.curriculumVersionId().toString(), createdAt);
    }
    admin(
        "INSERT INTO preparation.selected_preparation (user_id, preparation_id, updated_at) VALUES (?::uuid, ?::uuid, now())"
            + " ON CONFLICT (user_id) DO UPDATE SET preparation_id = EXCLUDED.preparation_id",
        user.toString(), id.toString());
    return id;
  }

  private static JsonNode json(ResponseEntity<String> r) throws Exception {
    return JSON.readTree(r.getBody());
  }

  // ---- the BFF workload + its delegated user -----------------------------------------------------------------------

  @Test
  void theBffWorkloadResolvesTheDelegatedUsersSelectionInTheExactWireShape() throws Exception {
    UUID user = UUID.randomUUID();
    UUID selected = seedSelected(user, "user_created", "2026-09-07T12:00:00.123456Z");

    ResponseEntity<String> r = get(bffFor(user));

    assertThat(r.getStatusCode().value()).isEqualTo(200);
    assertThat(r.getHeaders().getCacheControl()).contains("no-store");
    JsonNode body = json(r);
    assertThat(body.fieldNames()).toIterable().containsExactly("preparation");
    JsonNode p = body.get("preparation");
    assertThat(p.fieldNames()).toIterable().containsExactly("id", "userId", "examVersionId", "curriculumVersionId", "origin", "createdAt");
    assertThat(p.get("id").asText()).isEqualTo(selected.toString());
    assertThat(p.get("userId").asText()).isEqualTo(user.toString());
    assertThat(p.get("origin").asText()).isEqualTo("user_created");
  }

  @Test
  void aUserWithNoSelectionIsTheTyped404_neverAFallback() throws Exception {
    UUID user = UUID.randomUUID();
    // the user OWNS a baseline Preparation but has NO selected pointer: still no fallback
    UUID baseline = TARGET.baselinePreparationId(user);
    admin(
        "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, created_at, migrated_at, migrated_from)"
            + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'migration_baseline', now(), now(), ?)",
        baseline.toString(), user.toString(), TARGET.examVersionId().toString(), TARGET.curriculumVersionId().toString(), TARGET.migratedFrom());

    ResponseEntity<String> r = get(bffFor(user));

    assertThat(r.getStatusCode().value()).isEqualTo(404);
    JsonNode body = json(r);
    assertThat(body.get("code").asText()).isEqualTo("NO_SELECTED_PREPARATION");
    assertThat(body.get("category").asText()).isEqualTo("NOT_FOUND");
    assertThat(r.getBody()).doesNotContain(baseline.toString());
  }

  @Test
  void crossUserFailsClosed_theSubjectIsOnlyTheVerifiedTokenSub() throws Exception {
    UUID alice = UUID.randomUUID();
    UUID bob = UUID.randomUUID();
    UUID aliceSelected = seedSelected(alice, "user_created", "2026-10-01T00:00:00Z");
    UUID bobSelected = seedSelected(bob, "user_created", "2026-10-02T00:00:00Z");

    JsonNode asBob = json(get(bffFor(bob))).get("preparation");
    assertThat(asBob.get("id").asText()).isEqualTo(bobSelected.toString());
    assertThat(asBob.get("userId").asText()).isEqualTo(bob.toString());

    // hostile selector-shaped headers change nothing — and a selector-shaped QUERY is refused outright
    HttpHeaders hostile = bffFor(bob);
    hostile.add("x-user-id", alice.toString());
    hostile.add("x-preparation-id", aliceSelected.toString());
    JsonNode stillBob = json(get(hostile)).get("preparation");
    assertThat(stillBob.get("id").asText()).isEqualTo(bobSelected.toString());

    ResponseEntity<String> withSelector = call(HttpMethod.GET, PATH + "?userId=" + alice, bffFor(bob), null);
    assertThat(withSelector.getStatusCode().value()).isEqualTo(400);
    assertThat(withSelector.getBody()).doesNotContain(aliceSelected.toString());
  }

  @Test
  void theRequestMustBeExactlyEmpty() {
    UUID user = UUID.randomUUID();
    seedSelected(user, "user_created", "2026-10-01T00:00:00Z");
    for (String query : List.of("?userId=" + user, "?preparationId=" + UUID.randomUUID(), "?x=1", "?")) {
      ResponseEntity<String> r = call(HttpMethod.GET, PATH + query, bffFor(user), null);
      assertThat(r.getStatusCode().value()).as(query).isIn(200, 400);
      if (!"?".equals(query)) assertThat(r.getStatusCode().value()).as(query).isEqualTo(400);
    }
  }

  // ---- the deny matrix -------------------------------------------------------------------------------------------

  @Test
  void everythingButTheBffWorkloadIsA403_andAMissingOrInvalidDelegatedTokenIsA401() {
    UUID user = UUID.randomUUID();
    UUID selected = seedSelected(user, "user_created", "2026-10-01T00:00:00Z");
    String leaked = selected.toString();

    HttpHeaders endUserOnly = new HttpHeaders();
    endUserOnly.setBearerAuth(AbstractAppIT.JWKS.validToken(user));
    HttpHeaders readApiWithUser = workload("read-api", READ_API_CREDENTIAL);
    readApiWithUser.setBearerAuth(AbstractAppIT.JWKS.validToken(user));
    HttpHeaders wrongSecret = workload("core", "wrong");
    wrongSecret.setBearerAuth(AbstractAppIT.JWKS.validToken(user));
    HttpHeaders crossed = workload("core", READ_API_CREDENTIAL);
    crossed.setBearerAuth(AbstractAppIT.JWKS.validToken(user));
    HttpHeaders noCaller = workload(null, CORE_CREDENTIAL);
    noCaller.setBearerAuth(AbstractAppIT.JWKS.validToken(user));
    HttpHeaders secretAsBearer = new HttpHeaders();
    secretAsBearer.setBearerAuth(CORE_CREDENTIAL);

    for (HttpHeaders denied : List.of(new HttpHeaders(), endUserOnly, readApiWithUser, wrongSecret, crossed, noCaller, secretAsBearer)) {
      ResponseEntity<String> r = get(denied);
      assertThat(r.getStatusCode().value()).isEqualTo(403);
      assertThat(r.getBody() == null ? "" : r.getBody()).doesNotContain(leaked);
    }

    HttpHeaders noUser = workload("core", CORE_CREDENTIAL);
    for (String token :
        List.of(
            AbstractAppIT.JWKS.expiredToken(user),
            AbstractAppIT.JWKS.forgedSignatureToken(user),
            AbstractAppIT.JWKS.wrongAudienceToken(user),
            AbstractAppIT.JWKS.wrongIssuerToken(user),
            AbstractAppIT.JWKS.nonUuidSubToken(),
            AbstractAppIT.JWKS.missingSubToken(),
            "not-a-jwt")) {
      HttpHeaders h = workload("core", CORE_CREDENTIAL);
      h.setBearerAuth(token);
      ResponseEntity<String> r = get(h);
      assertThat(r.getStatusCode().value()).isEqualTo(401);
      assertThat(r.getBody() == null ? "" : r.getBody()).doesNotContain(leaked);
    }
    assertThat(get(noUser).getStatusCode().value()).isEqualTo(401);
  }

  @Test
  void onlyGetIsBound() {
    UUID user = UUID.randomUUID();
    UUID selected = seedSelected(user, "user_created", "2026-10-01T00:00:00Z");
    for (HttpMethod method : List.of(HttpMethod.POST, HttpMethod.PUT, HttpMethod.DELETE, HttpMethod.PATCH)) {
      HttpHeaders h = bffFor(user);
      h.setContentType(MediaType.APPLICATION_JSON);
      ResponseEntity<String> r = call(method, PATH, h, "{\"preparationId\":\"" + UUID.randomUUID() + "\"}");
      assertThat(r.getStatusCode().is2xxSuccessful()).as(method.name()).isFalse();
      assertThat(r.getBody() == null ? "" : r.getBody()).doesNotContain(selected.toString());
    }
  }

  // ---- golden parity -------------------------------------------------------------------------------------------

  @Test
  void theWireFormMatchesTheW3fGoldenVectors() throws Exception {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null && !Files.isRegularFile(dir.resolve("contracts/conformance/preparation.get-selected-preparation.v1.golden.json"))) {
      dir = dir.getParent();
    }
    assertThat(dir).isNotNull();
    JsonNode golden = JSON.readTree(Files.readString(dir.resolve("contracts/conformance/preparation.get-selected-preparation.v1.golden.json")));
    int matched = 0;
    for (JsonNode vector : golden.get("vectors")) {
      if (vector.has("domain")) {
        JsonNode domain = vector.get("domain");
        UUID user = UUID.fromString(domain.get("userId").asText());
        UUID id = UUID.fromString(domain.get("id").asText());
        admin(
            "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, created_at, migrated_at, migrated_from)"
                + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, ?, ?::timestamptz, "
                + ("migration_baseline".equals(domain.get("origin").asText()) ? "now(), ?" : "NULL, ?") + ")",
            id.toString(), user.toString(), domain.get("examVersionId").asText(), domain.get("curriculumVersionId").asText(),
            domain.get("origin").asText(), domain.get("createdAt").asText(),
            domain.has("migratedFrom") ? domain.get("migratedFrom").asText() : null);
        admin("INSERT INTO preparation.selected_preparation (user_id, preparation_id, updated_at) VALUES (?::uuid, ?::uuid, now())", user.toString(), id.toString());

        ResponseEntity<String> r = get(bffFor(user));
        assertThat(r.getStatusCode().value()).as(vector.get("name").asText()).isEqualTo(200);
        assertThat(JSON.readTree(r.getBody())).as(vector.get("name").asText()).isEqualTo(vector.get("response"));
      } else {
        ResponseEntity<String> r = get(bffFor(UUID.randomUUID()));
        assertThat(r.getStatusCode().value()).isEqualTo(404);
        JsonNode failure = vector.get("failure");
        assertThat(json(r).get("category").asText()).isEqualTo(failure.get("category").asText());
        assertThat(json(r).get("code").asText()).isEqualTo(failure.get("code").asText());
      }
      matched++;
    }
    assertThat(matched).isEqualTo(golden.get("vectors").size()).isGreaterThanOrEqualTo(3);
  }

  @TestConfiguration
  static class ItBeans {
    @Bean
    com.nimbusds.jose.jwk.source.JWKSource<com.nimbusds.jose.proc.SecurityContext> testJwkSource() {
      return AbstractAppIT.JWKS.jwkSource();
    }
  }
}
