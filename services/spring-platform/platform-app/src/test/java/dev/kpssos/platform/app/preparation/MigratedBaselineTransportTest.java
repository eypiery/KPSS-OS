package dev.kpssos.platform.app.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.auth.AuthenticationFilter;
import dev.kpssos.platform.foundation.auth.JwksUserVerifier;
import dev.kpssos.platform.foundation.auth.ServiceAuthPolicy;
import dev.kpssos.platform.foundation.auth.WorkloadAuthenticator;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.PlatformExceptionHandler;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import dev.kpssos.platform.preparation.BaselineTarget;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery;
import dev.kpssos.platform.preparation.PreparationRepository;
import dev.kpssos.platform.preparation.PreparationRepository.BaselineEvidence;
import dev.kpssos.platform.preparation.PreparationRepository.MapRecord;
import dev.kpssos.platform.preparation.PreparationRepository.PreparationRecord;
import java.lang.reflect.Method;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * W4-C — the internal GET transport of {@code preparation.getMigratedBaselinePreparation}, exercised through the REAL
 * authentication filter (Stage-1 / Stage-0 workload auth + Supabase-style JWT user auth), the REAL controller, the REAL
 * domain query and the REAL error envelope — only the repository is a stub, so this is fast and hermetic. The full
 * application against real PostgreSQL is {@code MigratedBaselinePreparationTransportIT}.
 *
 * <p>No real credential appears anywhere: every secret below is an obviously synthetic test string.
 */
class MigratedBaselineTransportTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final JwksTestFixture JWKS = new JwksTestFixture();
  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;

  private static final UUID USER = UUID.fromString("00000000-0000-4000-8000-0000000e0001");
  private static final UUID USER_NO_BASELINE = UUID.fromString("00000000-0000-4000-8000-0000000e0003");
  private static final UUID USER_CORRUPT = UUID.fromString("00000000-0000-4000-8000-0000000e0004");
  private static final UUID OTHER_USER = UUID.fromString("00000000-0000-4000-8000-0000000e0005");

  private static final String READ_API = "read-api";
  private static final String READ_API_CREDENTIAL = "synthetic-read-api-credential";
  private static final String OTHER_WORKLOAD = "other-worker";
  private static final String OTHER_CREDENTIAL = "synthetic-other-worker-credential";
  private static final String LEGACY_SECRET = "synthetic-legacy-universal-secret";
  private static final String REGISTRY = "{\"read-api\":\"" + READ_API_CREDENTIAL + "\",\"other-worker\":\"" + OTHER_CREDENTIAL + "\"}";

  // ---- harness -------------------------------------------------------------------------------------------------

  private static PreparationRecord baseline(UUID id, UUID user) {
    return new PreparationRecord(id, user, TARGET.examVersionId(), TARGET.curriculumVersionId(), "migration_baseline", Instant.parse("2026-09-30T12:00:00Z"), TARGET.migratedFrom());
  }

  private static PreparationRepository repository() {
    PreparationRepository repo = mock(PreparationRepository.class);
    UUID id = TARGET.baselinePreparationId(USER);
    when(repo.findBaselineEvidence(USER))
        .thenReturn(new BaselineEvidence(Optional.of(new MapRecord(USER, id, "migration_baseline", TARGET.migratedFrom())), List.of(baseline(id, USER)), Optional.of(baseline(id, USER))));
    UUID otherId = TARGET.baselinePreparationId(OTHER_USER);
    when(repo.findBaselineEvidence(OTHER_USER))
        .thenReturn(new BaselineEvidence(Optional.of(new MapRecord(OTHER_USER, otherId, "migration_baseline", TARGET.migratedFrom())), List.of(baseline(otherId, OTHER_USER)), Optional.of(baseline(otherId, OTHER_USER))));
    when(repo.findBaselineEvidence(USER_NO_BASELINE)).thenReturn(new BaselineEvidence(Optional.empty(), List.of(), Optional.empty()));
    UUID orphan = TARGET.baselinePreparationId(USER_CORRUPT);
    when(repo.findBaselineEvidence(USER_CORRUPT)).thenReturn(new BaselineEvidence(Optional.empty(), List.of(baseline(orphan, USER_CORRUPT)), Optional.empty())); // baseline without map
    return repo;
  }

  private static FoundationProperties properties() {
    return new FoundationProperties("kpss-spring-platform", "0.1.0", "test", "api", "platform", null, null, null, null, null, null, null, null);
  }

  private static MockMvc mvc(ServiceAuthPolicy policy) {
    FoundationProperties.Auth auth = new FoundationProperties.Auth("https://kpss-os.test/jwks.json", JwksTestFixture.ISSUER, JwksTestFixture.AUDIENCE, null, 60);
    AuthenticationFilter filter = new AuthenticationFilter(new JwksUserVerifier(JWKS.jwkSource(), auth), new WorkloadAuthenticator(policy));
    MigratedBaselinePreparationController controller =
        new MigratedBaselinePreparationController(new Authorization(), new MigratedBaselinePreparationQuery(repository(), TARGET));
    return MockMvcBuilders.standaloneSetup(controller)
        .setControllerAdvice(new PlatformExceptionHandler(new StructuredLogger(properties(), JSON)))
        .addFilters(filter)
        .build();
  }

  private static ServiceAuthPolicy stage1() {
    return ServiceAuthPolicy.from(new FoundationProperties.Workload(REGISTRY, null), "KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON");
  }

  private static ServiceAuthPolicy stage0() {
    return ServiceAuthPolicy.from(new FoundationProperties.Workload(null, LEGACY_SECRET), "KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON");
  }

  private static MockHttpServletRequestBuilder asReadApi(MockHttpServletRequestBuilder request) {
    return request.header("x-service-caller", READ_API).header("x-service-auth", READ_API_CREDENTIAL);
  }

  private static MockHttpServletRequestBuilder route(String query) {
    return get(MigratedBaselinePreparationController.PATH + query);
  }

  private static MockHttpServletResponse call(MockMvc mvc, MockHttpServletRequestBuilder request) throws Exception {
    return mvc.perform(request).andReturn().getResponse();
  }

  private static boolean is2xx(MockHttpServletResponse r) {
    return r.getStatus() >= 200 && r.getStatus() < 300;
  }

  private static JsonNode body(MockHttpServletResponse response) throws Exception {
    return JSON.readTree(response.getContentAsString());
  }

  // ---- the allowlisted Read API workload ---------------------------------------------------------------------------

  @Test
  void theAllowlistedReadApiWorkloadGetsExactlyTheMinimalWireBody() throws Exception {
    MockHttpServletResponse r = call(mvc(stage1()), asReadApi(route("?userId=" + USER)));

    assertThat(r.getStatus()).isEqualTo(200);
    assertThat(r.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store");
    JsonNode b = body(r);
    assertThat(b.fieldNames()).toIterable().containsExactly("userId", "preparationId", "origin");
    assertThat(b.get("userId").asText()).isEqualTo(USER.toString());
    assertThat(b.get("preparationId").asText()).isEqualTo(TARGET.baselinePreparationId(USER).toString());
    assertThat(b.get("origin").asText()).isEqualTo("migration_baseline"); // the wire literal, not the Java enum name
    assertThat(r.getContentAsString()).doesNotContainIgnoringCase("examVersion").doesNotContainIgnoringCase("createdAt").doesNotContain(READ_API_CREDENTIAL);
  }

  @Test
  void aLearnerIdInAnyUuidCaseIsAcceptedAndEchoedCanonically() throws Exception {
    MockHttpServletResponse r = call(mvc(stage1()), asReadApi(route("?userId=" + USER.toString().toUpperCase())));
    assertThat(r.getStatus()).isEqualTo(200);
    assertThat(body(r).get("userId").asText()).isEqualTo(USER.toString());
  }

  @Test
  void theAnswerIsPerLearner() throws Exception {
    MockMvc mvc = mvc(stage1());
    assertThat(body(call(mvc, asReadApi(route("?userId=" + USER)))).get("preparationId").asText()).isEqualTo(TARGET.baselinePreparationId(USER).toString());
    assertThat(body(call(mvc, asReadApi(route("?userId=" + OTHER_USER)))).get("preparationId").asText()).isEqualTo(TARGET.baselinePreparationId(OTHER_USER).toString());
  }

  // ---- authentication / authorization: everyone else is denied ------------------------------------------------------

  private static void assertDenied(MockHttpServletResponse r) throws Exception {
    assertThat(r.getStatus()).isEqualTo(403);
    JsonNode b = body(r);
    assertThat(b.get("category").asText()).isEqualTo("FORBIDDEN");
    assertThat(r.getContentAsString()).doesNotContain(TARGET.baselinePreparationId(USER).toString()).doesNotContain("migration_baseline");
  }

  @Test
  void anUnauthenticatedCallerIsDenied() throws Exception {
    assertDenied(call(mvc(stage1()), route("?userId=" + USER)));
  }

  @Test
  void anOrdinaryEndUserBearerIsDenied_evenWhenItIsTheLearnersOwnValidToken() throws Exception {
    MockMvc mvc = mvc(stage1());
    assertDenied(call(mvc, route("?userId=" + USER).header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.validToken(USER)))); // the learner themselves
    assertDenied(call(mvc, route("?userId=" + USER).header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.validToken(OTHER_USER)))); // user A "as" user B
    assertDenied(call(mvc, route("?userId=" + OTHER_USER).header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.validToken(USER))));
  }

  @Test
  void forgedExpiredOrMalformedBearersAreDenied() throws Exception {
    MockMvc mvc = mvc(stage1());
    for (String token : List.of(JWKS.forgedSignatureToken(USER), JWKS.expiredToken(USER), JWKS.unknownKidToken(USER), JWKS.wrongIssuerToken(USER), "not.a.jwt")) {
      assertDenied(call(mvc, route("?userId=" + USER).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)));
    }
  }

  @Test
  void aWorkloadSecretPresentedAsABearerDoesNotAuthenticateStrictStage1() throws Exception {
    assertDenied(call(mvc(stage1()), route("?userId=" + USER).header(HttpHeaders.AUTHORIZATION, "Bearer " + READ_API_CREDENTIAL)));
  }

  @Test
  void aRegisteredButUnallowlistedWorkloadIsDenied() throws Exception {
    MockMvc mvc = mvc(stage1());
    assertDenied(call(mvc, route("?userId=" + USER).header("x-service-caller", OTHER_WORKLOAD).header("x-service-auth", OTHER_CREDENTIAL)));
  }

  @Test
  void aWrongOrCrossedCredentialIsDenied() throws Exception {
    MockMvc mvc = mvc(stage1());
    assertDenied(call(mvc, route("?userId=" + USER).header("x-service-caller", READ_API).header("x-service-auth", "wrong")));
    assertDenied(call(mvc, route("?userId=" + USER).header("x-service-caller", READ_API).header("x-service-auth", OTHER_CREDENTIAL)));
    assertDenied(call(mvc, route("?userId=" + USER).header("x-service-caller", "unknown-caller").header("x-service-auth", READ_API_CREDENTIAL)));
    assertDenied(call(mvc, route("?userId=" + USER).header("x-service-auth", READ_API_CREDENTIAL))); // no caller id at all
  }

  @Test
  void theStage0LegacyUniversalSecretPrincipalIsDenied() throws Exception {
    // the legacy principal really IS authenticated as 'stage0-legacy' by the accepted authenticator …
    MockHttpServletRequest raw = new MockHttpServletRequest();
    raw.addHeader("x-service-caller", READ_API);
    raw.addHeader("x-service-auth", LEGACY_SECRET);
    assertThat(new WorkloadAuthenticator(stage0()).authenticate(raw).orElseThrow().callerId()).isEqualTo(MigratedBaselineCallerPolicy.STAGE0_LEGACY_CALLER_ID);
    // … and the endpoint refuses it, however it presents itself
    MockMvc mvc = mvc(stage0());
    assertDenied(call(mvc, route("?userId=" + USER).header("x-service-caller", READ_API).header("x-service-auth", LEGACY_SECRET)));
    assertDenied(call(mvc, route("?userId=" + USER).header("x-service-caller", "stage0-legacy").header("x-service-auth", LEGACY_SECRET)));
    assertDenied(call(mvc, route("?userId=" + USER).header("x-service-caller", "anything").header("x-service-auth", LEGACY_SECRET)));
  }

  @Test
  void whenNoWorkloadAuthIsConfiguredNobodyCanCallIt() throws Exception {
    MockMvc mvc = mvc(ServiceAuthPolicy.from(new FoundationProperties.Workload(null, null), "KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON"));
    assertDenied(call(mvc, asReadApi(route("?userId=" + USER))));
  }

  @Test
  void aCallerIsAuthorizedBeforeItsInputIsEvenLooked_soAnUnauthorizedCallerLearnsNothingAboutValidation() throws Exception {
    MockMvc mvc = mvc(stage1());
    assertDenied(call(mvc, route("?userId=not-a-uuid")));
    assertDenied(call(mvc, route("")));
    assertDenied(call(mvc, route("?userId=not-a-uuid").header("x-service-caller", OTHER_WORKLOAD).header("x-service-auth", OTHER_CREDENTIAL)));
  }

  // ---- input validation ---------------------------------------------------------------------------------------------

  @Test
  void aMalformedMissingOrAmbiguousUserIdIsRejectedAs400() throws Exception {
    MockMvc mvc = mvc(stage1());
    List<String> bad =
        List.of(
            "",
            "?userId=",
            "?userId=not-a-uuid",
            "?userId=1-1-1-1-1", // UUID.fromString would accept this; the strict gate does not
            "?userId=" + USER + "x",
            "?userId=" + USER + "&userId=" + OTHER_USER, // two values
            "?userId=" + USER.toString().replace("-", ""),
            "?userId=%20" + USER,
            "?user_id=" + USER,
            "?UserId=" + USER);
    for (String q : bad) {
      MockHttpServletResponse r = call(mvc, asReadApi(route(q)));
      assertThat(r.getStatus()).as(q).isEqualTo(400);
      assertThat(body(r).get("category").asText()).as(q).isEqualTo("VALIDATION");
    }
  }

  // ---- nothing but userId selects or alters the answer ----------------------------------------------------------------

  @Test
  void noOtherParameterOrHeaderCanSelectOrChangeTheAnswer() throws Exception {
    MockMvc mvc = mvc(stage1());
    String expected = TARGET.baselinePreparationId(USER).toString();
    MockHttpServletRequestBuilder hostile =
        asReadApi(route("?userId=" + USER + "&preparationId=" + UUID.randomUUID() + "&selected=true&origin=user_created&limit=1&order=desc"))
            .header("x-user-id", OTHER_USER.toString())
            .header("x-forwarded-user", OTHER_USER.toString())
            .header("x-preparation-id", UUID.randomUUID().toString());
    MockHttpServletResponse r = call(mvc, hostile);
    assertThat(r.getStatus()).isEqualTo(200);
    assertThat(body(r).get("userId").asText()).isEqualTo(USER.toString());
    assertThat(body(r).get("preparationId").asText()).isEqualTo(expected);
  }

  // ---- typed failures → the canonical envelope ----------------------------------------------------------------------

  @Test
  void noMigratedBaselineIsA404WithTheTypedCode() throws Exception {
    MockHttpServletResponse r = call(mvc(stage1()), asReadApi(route("?userId=" + USER_NO_BASELINE)));
    assertThat(r.getStatus()).isEqualTo(404);
    JsonNode b = body(r);
    assertThat(b.get("code").asText()).isEqualTo("NO_MIGRATED_BASELINE_PREPARATION");
    assertThat(b.get("category").asText()).isEqualTo("NOT_FOUND");
    assertThat(r.getContentAsString()).doesNotContain(USER_NO_BASELINE.toString()).doesNotContain("NO_SELECTED_PREPARATION");
  }

  @Test
  void anIntegrityViolationIsA409WithTheTypedCode_andRevealsNoPreparationData() throws Exception {
    MockHttpServletResponse r = call(mvc(stage1()), asReadApi(route("?userId=" + USER_CORRUPT)));
    assertThat(r.getStatus()).isEqualTo(409);
    JsonNode b = body(r);
    assertThat(b.get("code").asText()).isEqualTo("MIGRATION_BASELINE_INTEGRITY_VIOLATION");
    assertThat(b.get("category").asText()).isEqualTo("CONFLICT");
    String raw = r.getContentAsString();
    assertThat(raw).doesNotContain(USER_CORRUPT.toString()).doesNotContain(TARGET.baselinePreparationId(USER_CORRUPT).toString()).doesNotContainIgnoringCase("select ").doesNotContainIgnoringCase("jdbc").doesNotContain("BASELINE_WITHOUT_MAP");
  }

  // ---- the route is read-only and singular --------------------------------------------------------------------------

  @Test
  void onlyGetSucceeds_everyMutatingMethodIsRefusedAndLeaksNothing() throws Exception {
    MockMvc mvc = mvc(stage1());
    String path = MigratedBaselinePreparationController.PATH + "?userId=" + USER;
    for (MockHttpServletRequestBuilder request : List.of(post(path), put(path), patch(path), delete(path))) {
      MockHttpServletResponse r = call(mvc, asReadApi(request));
      assertThat(is2xx(r)).as(request.toString()).isFalse();
      assertThat(r.getContentAsString()).doesNotContain(TARGET.baselinePreparationId(USER).toString());
    }
  }

  @Test
  void noCreateSelectOrListRouteExistsBesideIt() throws Exception {
    MockMvc mvc = mvc(stage1());
    for (String path : List.of("/v1/internal/preparation", "/v1/internal/preparations", "/v1/internal/preparation/select", "/v1/internal/preparation/list", "/v1/internal/preparation/create", "/v1/internal/preparation/selected", "/v1/preparations", "/preparations")) {
      for (MockHttpServletRequestBuilder request : List.of(get(path + "?userId=" + USER), post(path))) {
        MockHttpServletResponse r = call(mvc, asReadApi(request));
        assertThat(is2xx(r)).as(path).isFalse();
      }
    }
  }

  @Test
  void theControllerExposesExactlyOneHandler_aGetOnTheContractsRoute() throws Exception {
    List<Method> handlers =
        Arrays.stream(MigratedBaselinePreparationController.class.getDeclaredMethods())
            .filter(m -> m.isAnnotationPresent(GetMapping.class) || m.isAnnotationPresent(PostMapping.class) || m.isAnnotationPresent(PutMapping.class)
                || m.isAnnotationPresent(PatchMapping.class) || m.isAnnotationPresent(DeleteMapping.class) || m.isAnnotationPresent(RequestMapping.class))
            .toList();
    assertThat(handlers).hasSize(1);
    assertThat(handlers.get(0).getAnnotation(GetMapping.class)).isNotNull();
    assertThat(handlers.get(0).getAnnotation(GetMapping.class).value()).containsExactly("/v1/internal/preparation/migrated-baseline");
    // …and that route is exactly what the neutral contract binds
    String transport = JSON.readTree(java.nio.file.Files.readString(repoRoot().resolve("contracts/schema/queries/preparation.get-migrated-baseline-preparation.v1.json"))).get("x-contract").get("transport").asText();
    assertThat(transport).startsWith("GET " + MigratedBaselinePreparationController.PATH + "?userId=");
  }

  private static java.nio.file.Path repoRoot() {
    java.nio.file.Path dir = java.nio.file.Path.of("").toAbsolutePath();
    while (dir != null) {
      if (java.nio.file.Files.isRegularFile(dir.resolve("contracts/schema/index.json"))) return dir;
      dir = dir.getParent();
    }
    throw new IllegalStateException("repository root not found");
  }

  // ---- the caller policy itself ---------------------------------------------------------------------------------------

  @Test
  void theCallerAllowlistIsExactlyTheReadApiWorkload_andNeverTheLegacyPrincipal() {
    assertThat(MigratedBaselineCallerPolicy.READ_API_CALLER_ID).isEqualTo("read-api");
    assertThat(MigratedBaselineCallerPolicy.STAGE0_LEGACY_CALLER_ID).isEqualTo("stage0-legacy");
    assertThat(MigratedBaselineCallerPolicy.READ_API_CALLER_ID).isNotEqualTo(MigratedBaselineCallerPolicy.STAGE0_LEGACY_CALLER_ID);
  }
}
