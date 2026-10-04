package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.app.PlatformApplication;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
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
 * W4-G — the full application with the Account Lifecycle context ENABLED against real PostgreSQL 17 and the REAL committed
 * migrations: {@code GET /v1/internal/account-lifecycle/materialization-eligibility} end to end through the real servlet
 * stack, the real Stage-1 workload authentication, the real Supabase-style JWT user authentication, the real repository
 * (the context's own non-privileged runtime role) and the real error envelope.
 *
 * <p>Every learner id is synthetic and random; every credential is an obviously synthetic test string.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(MaterializationEligibilityTransportIT.ItBeans.class)
class MaterializationEligibilityTransportIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String ACCOUNT_ROLE = "kpss_account_lifecycle_app";
  private static final String ACCOUNT_PW = "syn_account_transport_pw";
  private static final String READ_API_CREDENTIAL = "synthetic-read-api-credential";
  private static final String OTHER_CREDENTIAL = "synthetic-other-worker-credential";
  private static final String PATH = "/v1/internal/account-lifecycle/materialization-eligibility";

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_eligibility")
          .withUsername("eligibility_admin")
          .withPassword("eligibility_admin_pw");

  static {
    DB.start();
    // The context's own runtime role is provisioned BEFORE the app migrates, so V003's conditional GRANT wires it.
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        java.sql.Statement s = c.createStatement()) {
      s.execute("DROP ROLE IF EXISTS " + ACCOUNT_ROLE);
      s.execute("CREATE ROLE " + ACCOUNT_ROLE + " LOGIN PASSWORD '" + ACCOUNT_PW + "'");
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the account runtime role", e);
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
    registry.add("kpss.platform.account.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.account.datasource.username", () -> ACCOUNT_ROLE);
    registry.add("kpss.platform.account.datasource.password", () -> ACCOUNT_PW);
    registry.add("kpss.platform.auth.jwks-uri", () -> "https://kpss-os.test/.well-known/jwks.json");
    registry.add("kpss.platform.auth.issuer", () -> dev.kpssos.platform.foundation.testsupport.JwksTestFixture.ISSUER);
    registry.add("kpss.platform.auth.audience", () -> dev.kpssos.platform.foundation.testsupport.JwksTestFixture.AUDIENCE);
    registry.add(
        "kpss.platform.workload.caller-registry-json",
        () -> "{\"read-api\":\"" + READ_API_CREDENTIAL + "\",\"core\":\"" + OTHER_CREDENTIAL + "-core\",\"planner-api\":\"" + OTHER_CREDENTIAL + "-planner-api\"}");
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

  private static long count(String table) {
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        PreparedStatement ps = c.prepareStatement("SELECT count(*) FROM account_lifecycle." + table);
        ResultSet rs = ps.executeQuery()) {
      rs.next();
      return rs.getLong(1);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private static UUID seed(String standing, long version) {
    UUID user = UUID.randomUUID();
    admin("INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version) VALUES (?::uuid, ?, ?)", user.toString(), standing, version);
    return user;
  }

  // ---- the allowlisted Read API workload ---------------------------------------------------------------------------

  @Test
  void anActiveLearnerIsEligibleEndToEnd() throws Exception {
    UUID user = seed("active", 0);

    ResponseEntity<String> r = get(user.toString(), readApi());

    assertThat(r.getStatusCode().value()).isEqualTo(200);
    JsonNode b = json(r);
    assertThat(b.fieldNames()).toIterable().containsExactly("userId", "eligible");
    assertThat(b.get("userId").asText()).isEqualTo(user.toString());
    assertThat(b.get("eligible").asBoolean()).isTrue();
    assertThat(r.getHeaders().getCacheControl()).contains("no-store");
  }

  @Test
  void aSuspendedLearnerIsEligibleEndToEnd() throws Exception {
    UUID user = seed("suspended", 5);

    ResponseEntity<String> r = get(user.toString(), readApi());

    assertThat(r.getStatusCode().value()).isEqualTo(200);
    assertThat(json(r).get("eligible").asBoolean()).isTrue();
    assertThat(r.getBody()).doesNotContain("suspended").doesNotContain("statusVersion");
  }

  @Test
  void aPendingDeletionLearnerIsTyped409() throws Exception {
    UUID user = seed("pending_deletion", 3);

    ResponseEntity<String> r = get(user.toString(), readApi());

    assertThat(r.getStatusCode().value()).isEqualTo(409);
    assertThat(json(r).get("code").asText()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
    assertThat(r.getBody()).doesNotContain(user.toString()).doesNotContain("pending_deletion").doesNotContain("statusVersion");
  }

  @Test
  void aTerminatedLearnerIsTyped409_identicalToPendingDeletion() throws Exception {
    UUID pending = seed("pending_deletion", 3);
    UUID terminated = seed("terminated", 9);

    ResponseEntity<String> p = get(pending.toString(), readApi());
    ResponseEntity<String> t = get(terminated.toString(), readApi());

    assertThat(t.getStatusCode().value()).isEqualTo(409);
    assertThat(json(t).get("code").asText()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
    assertThat(t.getStatusCode()).isEqualTo(p.getStatusCode());
    assertThat(json(t).get("code")).isEqualTo(json(p).get("code"));
    assertThat(json(t).get("message")).isEqualTo(json(p).get("message"));
    assertThat(t.getBody()).doesNotContain(terminated.toString()).doesNotContain("terminated");
  }

  @Test
  void anUnknownLearnerIsTyped404_andIsNeverCreated() throws Exception {
    long standingsBefore = count("account_standing");
    long transitionsBefore = count("account_standing_transition");
    UUID unknown = UUID.randomUUID();

    ResponseEntity<String> r = get(unknown.toString(), readApi());
    get(unknown.toString(), readApi());

    assertThat(r.getStatusCode().value()).isEqualTo(404);
    assertThat(json(r).get("code").asText()).isEqualTo("MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED");
    assertThat(r.getBody()).doesNotContain("\"eligible\"").doesNotContain(unknown.toString());
    assertThat(count("account_standing")).isEqualTo(standingsBefore);
    assertThat(count("account_standing_transition")).isEqualTo(transitionsBefore);
  }

  @Test
  void theAnswerFollowsTheOwnersStateAcrossRequests() throws Exception {
    UUID user = seed("active", 0);
    assertThat(get(user.toString(), readApi()).getStatusCode().value()).isEqualTo(200);

    admin("UPDATE account_lifecycle.account_standing SET standing = 'pending_deletion', status_version = 1 WHERE user_id = ?::uuid", user.toString());
    assertThat(get(user.toString(), readApi()).getStatusCode().value()).isEqualTo(409);

    admin("UPDATE account_lifecycle.account_standing SET standing = 'terminated', status_version = 2 WHERE user_id = ?::uuid", user.toString());
    assertThat(get(user.toString(), readApi()).getStatusCode().value()).isEqualTo(409);
  }

  // ---- everyone else is denied -----------------------------------------------------------------------------------------

  private static void assertDenied(ResponseEntity<String> r, UUID user) throws Exception {
    assertThat(r.getStatusCode().value()).isEqualTo(403);
    assertThat(json(r).get("category").asText()).isEqualTo("FORBIDDEN");
    assertThat(r.getBody()).doesNotContain(user.toString()).doesNotContain("eligible").doesNotContain("MATERIALIZATION").doesNotContain("read-api").doesNotContainIgnoringCase("standing");
  }

  @Test
  void aDeletedLearnersStateIsNotDisclosedToADeniedCaller() throws Exception {
    UUID deleted = seed("terminated", 9);
    UUID live = seed("active", 0);

    ResponseEntity<String> forDeleted = get(deleted.toString(), workload("core", OTHER_CREDENTIAL + "-core"));
    ResponseEntity<String> forLive = get(live.toString(), workload("core", OTHER_CREDENTIAL + "-core"));

    assertDenied(forDeleted, deleted);
    assertDenied(forLive, live);
    // indistinguishable: a denied caller cannot tell a deleted learner from a live one
    assertThat(json(forDeleted).get("code")).isEqualTo(json(forLive).get("code"));
    assertThat(json(forDeleted).get("message")).isEqualTo(json(forLive).get("message"));
  }

  @Test
  void anUnauthenticatedCallerIsDenied() throws Exception {
    UUID user = seed("active", 0);

    assertDenied(get(user.toString(), new HttpHeaders()), user);
  }

  @Test
  void aRegisteredButUnallowlistedWorkloadIsDenied() throws Exception {
    UUID user = seed("active", 0);

    assertDenied(get(user.toString(), workload("core", OTHER_CREDENTIAL + "-core")), user);
    assertDenied(get(user.toString(), workload("planner-api", OTHER_CREDENTIAL + "-planner-api")), user);
  }

  @Test
  void aWrongOrCrossedCredentialIsDenied() throws Exception {
    UUID user = seed("active", 0);

    assertDenied(get(user.toString(), workload("read-api", "wrong")), user);
    assertDenied(get(user.toString(), workload("read-api", OTHER_CREDENTIAL + "-core")), user); // read-api presenting core's real credential
    assertDenied(get(user.toString(), workload("core", READ_API_CREDENTIAL)), user); // core presenting read-api's real credential
    assertDenied(get(user.toString(), workload(null, READ_API_CREDENTIAL)), user); // no caller id
  }

  @Test
  void anEndUserBearerIsDenied_evenTheLearnersOwnValidToken() throws Exception {
    UUID user = seed("active", 0);
    HttpHeaders bearer = new HttpHeaders();
    bearer.add(HttpHeaders.AUTHORIZATION, "Bearer " + AbstractAppIT.JWKS.validToken(user));

    assertDenied(get(user.toString(), bearer), user);
  }

  @Test
  void aWorkloadSecretPresentedAsABearerDoesNotAuthenticate() throws Exception {
    UUID user = seed("active", 0);
    HttpHeaders bearer = new HttpHeaders();
    bearer.add(HttpHeaders.AUTHORIZATION, "Bearer " + READ_API_CREDENTIAL);

    assertDenied(get(user.toString(), bearer), user);
  }

  @Test
  void anUnauthorizedCallerLearnsNothingAboutValidation() throws Exception {
    ResponseEntity<String> malformed = exchange(HttpMethod.GET, PATH + "?userId=not-a-uuid", new HttpHeaders());
    ResponseEntity<String> missing = exchange(HttpMethod.GET, PATH, workload("core", OTHER_CREDENTIAL + "-core"));

    assertThat(malformed.getStatusCode().value()).isEqualTo(403);
    assertThat(missing.getStatusCode().value()).isEqualTo(403);
  }

  // ---- input, methods, other routes -------------------------------------------------------------------------------------

  @Test
  void aMalformedUserIdIsA400ForTheAllowlistedCaller() throws Exception {
    for (String q : List.of("", "?userId=", "?userId=not-a-uuid", "?userId=1-1-1-1-1")) {
      ResponseEntity<String> r = exchange(HttpMethod.GET, PATH + q, readApi());
      assertThat(r.getStatusCode().value()).as(q).isEqualTo(400);
      assertThat(json(r).get("category").asText()).as(q).isEqualTo("VALIDATION");
    }
  }

  @Test
  void onlyGetSucceeds_andNothingIsWritten() throws Exception {
    UUID user = seed("active", 0);
    long standingsBefore = count("account_standing");
    long transitionsBefore = count("account_standing_transition");

    for (HttpMethod method : List.of(HttpMethod.POST, HttpMethod.PUT, HttpMethod.DELETE)) {
      ResponseEntity<String> r = exchange(method, PATH + "?userId=" + user, readApi());
      assertThat(r.getStatusCode().is2xxSuccessful()).as(method.name()).isFalse();
    }

    assertThat(count("account_standing")).isEqualTo(standingsBefore);
    assertThat(count("account_standing_transition")).isEqualTo(transitionsBefore);
  }

  @Test
  void noPublicOrSiblingAccountRouteExists() {
    for (String path : List.of("/account", "/accounts", "/account/standing", "/v1/account", "/v1/accounts", "/v1/account/materialization-eligibility", "/v1/internal/account-lifecycle/standing", "/v1/internal/account-lifecycle")) {
      ResponseEntity<String> r = exchange(HttpMethod.GET, path + "?userId=" + UUID.randomUUID(), readApi());
      assertThat(r.getStatusCode().is2xxSuccessful()).as(path).isFalse();
    }
  }

  @TestConfiguration
  static class ItBeans {
    @Bean
    com.nimbusds.jose.jwk.source.JWKSource<com.nimbusds.jose.proc.SecurityContext> testJwkSource() {
      return AbstractAppIT.JWKS.jwkSource();
    }
  }
}
