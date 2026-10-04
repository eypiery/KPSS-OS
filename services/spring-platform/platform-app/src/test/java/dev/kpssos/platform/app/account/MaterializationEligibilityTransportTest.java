package dev.kpssos.platform.app.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.AccountStandingRepository;
import dev.kpssos.platform.account.MaterializationEligibilityPolicy;
import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.auth.AuthenticationFilter;
import dev.kpssos.platform.foundation.auth.JwksUserVerifier;
import dev.kpssos.platform.foundation.auth.ServiceAuthPolicy;
import dev.kpssos.platform.foundation.auth.WorkloadAuthenticator;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.PlatformExceptionHandler;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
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
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * W4-G — the internal GET transport of {@code account.getMaterializationEligibility}, exercised through the REAL
 * authentication filter (Stage-1 / Stage-0 workload auth + Supabase-style JWT user auth), the REAL controller, the REAL
 * domain query and policy and the REAL error envelope — only the {@link AccountStandingRepository} is a Mockito double, so
 * this is fast and hermetic AND every denial can be proven to have caused ZERO standing reads. The full application against
 * real PostgreSQL is {@code MaterializationEligibilityTransportIT}.
 *
 * <p>No real credential appears anywhere: every secret below is an obviously synthetic test string.
 */
class MaterializationEligibilityTransportTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final JwksTestFixture JWKS = new JwksTestFixture();
  private static final Instant WHEN = Instant.parse("2026-09-30T12:00:00Z");

  private static final UUID ACTIVE = UUID.fromString("00000000-0000-4000-8000-0000000a0001");
  private static final UUID SUSPENDED = UUID.fromString("00000000-0000-4000-8000-0000000a0002");
  private static final UUID PENDING = UUID.fromString("00000000-0000-4000-8000-0000000a0003");
  private static final UUID TERMINATED = UUID.fromString("00000000-0000-4000-8000-0000000a0004");
  private static final UUID MISSING = UUID.fromString("00000000-0000-4000-8000-0000000a0005");

  private static final String READ_API = "read-api";
  private static final String READ_API_CREDENTIAL = "synthetic-read-api-credential";
  private static final String OTHER_CREDENTIAL = "synthetic-other-worker-credential";
  private static final String LEGACY_SECRET = "synthetic-legacy-universal-secret";
  /** The read-api plus every other workload the platform could register; none of them but read-api may ask. */
  private static final List<String> OTHER_WORKLOADS = List.of("core", "planner-api", "ai-api", "analytics-api", "other-worker");

  private static final String REGISTRY =
      "{\"read-api\":\"" + READ_API_CREDENTIAL + "\",\"core\":\"" + OTHER_CREDENTIAL + "-core\",\"planner-api\":\"" + OTHER_CREDENTIAL + "-planner-api\",\"ai-api\":\""
          + OTHER_CREDENTIAL + "-ai-api\",\"analytics-api\":\"" + OTHER_CREDENTIAL + "-analytics-api\",\"other-worker\":\"" + OTHER_CREDENTIAL + "-other-worker\"}";

  // ---- harness -------------------------------------------------------------------------------------------------

  private static AccountStanding standing(UUID user, AccountStandingState state) {
    return new AccountStanding(user, state, 11, WHEN, WHEN);
  }

  /** A fresh repository double that knows the five learners. */
  private static AccountStandingRepository repository() {
    AccountStandingRepository repo = mock(AccountStandingRepository.class);
    when(repo.findByUserId(ACTIVE)).thenReturn(Optional.of(standing(ACTIVE, AccountStandingState.Active)));
    when(repo.findByUserId(SUSPENDED)).thenReturn(Optional.of(standing(SUSPENDED, AccountStandingState.Suspended)));
    when(repo.findByUserId(PENDING)).thenReturn(Optional.of(standing(PENDING, AccountStandingState.PendingDeletion)));
    when(repo.findByUserId(TERMINATED)).thenReturn(Optional.of(standing(TERMINATED, AccountStandingState.Terminated)));
    when(repo.findByUserId(MISSING)).thenReturn(Optional.empty());
    return repo;
  }

  private static FoundationProperties properties() {
    return new FoundationProperties("kpss-spring-platform", "0.1.0", "test", "api", "platform", null, null, null, null, null, null, null, null);
  }

  private static MockMvc mvc(ServiceAuthPolicy policy, AccountStandingRepository repo) {
    FoundationProperties.Auth auth = new FoundationProperties.Auth("https://kpss-os.test/jwks.json", JwksTestFixture.ISSUER, JwksTestFixture.AUDIENCE, null, 60);
    AuthenticationFilter filter = new AuthenticationFilter(new JwksUserVerifier(JWKS.jwkSource(), auth), new WorkloadAuthenticator(policy));
    MaterializationEligibilityController controller =
        new MaterializationEligibilityController(new Authorization(), new MaterializationEligibilityQuery(repo, MaterializationEligibilityPolicy.standard()));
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

  private static MockHttpServletRequestBuilder asWorkload(MockHttpServletRequestBuilder request, String caller) {
    return request.header("x-service-caller", caller).header("x-service-auth", OTHER_CREDENTIAL + "-" + caller);
  }

  private static MockHttpServletRequestBuilder route(String query) {
    return get(MaterializationEligibilityController.PATH + query);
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

  // ---- the allowlisted Read API workload: every defined standing ---------------------------------------------------

  @Test
  void theAllowlistedReadApiWorkloadGetsExactlyTheMinimalWireBodyForAnActiveLearner() throws Exception {
    MockHttpServletResponse r = call(mvc(stage1(), repository()), asReadApi(route("?userId=" + ACTIVE)));

    assertThat(r.getStatus()).isEqualTo(200);
    assertThat(r.getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store");
    JsonNode b = body(r);
    assertThat(b.fieldNames()).toIterable().containsExactly("userId", "eligible");
    assertThat(b.get("userId").asText()).isEqualTo(ACTIVE.toString());
    assertThat(b.get("eligible").isBoolean()).isTrue();
    assertThat(b.get("eligible").asBoolean()).isTrue();
  }

  @Test
  void aSuspendedLearnerIsEligibleWithTheSameMinimalBody() throws Exception {
    MockHttpServletResponse r = call(mvc(stage1(), repository()), asReadApi(route("?userId=" + SUSPENDED)));

    assertThat(r.getStatus()).isEqualTo(200);
    JsonNode b = body(r);
    assertThat(b.fieldNames()).toIterable().containsExactly("userId", "eligible");
    assertThat(b.get("eligible").asBoolean()).isTrue();
  }

  @Test
  void aSuccessBodyLeaksNoStandingNoStatusVersionNoTimestampAndNoCredential() throws Exception {
    for (UUID user : List.of(ACTIVE, SUSPENDED)) {
      String raw = call(mvc(stage1(), repository()), asReadApi(route("?userId=" + user))).getContentAsString();
      assertThat(raw)
          .doesNotContainIgnoringCase("standing")
          .doesNotContainIgnoringCase("statusVersion")
          .doesNotContain("11") // the fixture's status version
          .doesNotContain("2026-09-30")
          .doesNotContainIgnoringCase("createdAt")
          .doesNotContainIgnoringCase("updatedAt")
          .doesNotContain("suspended")
          .doesNotContain("active")
          .doesNotContain(READ_API_CREDENTIAL);
    }
  }

  @Test
  void pendingDeletionIsATyped409_andRevealsNoStandingData() throws Exception {
    MockHttpServletResponse r = call(mvc(stage1(), repository()), asReadApi(route("?userId=" + PENDING)));

    assertThat(r.getStatus()).isEqualTo(409);
    JsonNode b = body(r);
    assertThat(b.get("code").asText()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
    assertThat(b.get("category").asText()).isEqualTo("CONFLICT");
    assertThat(r.getContentAsString()).doesNotContain(PENDING.toString()).doesNotContain("pending_deletion").doesNotContain("statusVersion");
  }

  @Test
  void terminatedIsATyped409_andRevealsNoStandingData() throws Exception {
    MockHttpServletResponse r = call(mvc(stage1(), repository()), asReadApi(route("?userId=" + TERMINATED)));

    assertThat(r.getStatus()).isEqualTo(409);
    JsonNode b = body(r);
    assertThat(b.get("code").asText()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
    assertThat(b.get("category").asText()).isEqualTo("CONFLICT");
    assertThat(r.getContentAsString()).doesNotContain(TERMINATED.toString()).doesNotContain("terminated").doesNotContain("statusVersion");
  }

  @Test
  void theTwoDeletionStatesAreByteIdenticalOnTheWire_nothingRevealsWhichOne() throws Exception {
    MockMvc mvc = mvc(stage1(), repository());
    MockHttpServletResponse pending = call(mvc, asReadApi(route("?userId=" + PENDING)));
    MockHttpServletResponse terminated = call(mvc, asReadApi(route("?userId=" + TERMINATED)));

    assertThat(pending.getStatus()).isEqualTo(terminated.getStatus());
    JsonNode p = body(pending);
    JsonNode t = body(terminated);
    assertThat(p.get("code")).isEqualTo(t.get("code"));
    assertThat(p.get("category")).isEqualTo(t.get("category"));
    assertThat(p.get("message")).isEqualTo(t.get("message"));
    assertThat(p.fieldNames()).toIterable().containsExactlyElementsOf(() -> t.fieldNames());
  }

  @Test
  void aMissingStandingIsATyped404_neverASuccess() throws Exception {
    MockHttpServletResponse r = call(mvc(stage1(), repository()), asReadApi(route("?userId=" + MISSING)));

    assertThat(r.getStatus()).isEqualTo(404);
    JsonNode b = body(r);
    assertThat(b.get("code").asText()).isEqualTo("MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED");
    assertThat(b.get("category").asText()).isEqualTo("NOT_FOUND");
    assertThat(r.getContentAsString()).doesNotContain(MISSING.toString()).doesNotContain("\"eligible\"");
  }

  @Test
  void aLearnerIdInAnyUuidCaseIsAcceptedAndEchoedCanonically() throws Exception {
    MockHttpServletResponse r = call(mvc(stage1(), repository()), asReadApi(route("?userId=" + ACTIVE.toString().toUpperCase())));

    assertThat(r.getStatus()).isEqualTo(200);
    assertThat(body(r).get("userId").asText()).isEqualTo(ACTIVE.toString());
  }

  @Test
  void theAnswerIsPerLearner() throws Exception {
    MockMvc mvc = mvc(stage1(), repository());
    assertThat(call(mvc, asReadApi(route("?userId=" + ACTIVE))).getStatus()).isEqualTo(200);
    assertThat(call(mvc, asReadApi(route("?userId=" + PENDING))).getStatus()).isEqualTo(409);
    assertThat(call(mvc, asReadApi(route("?userId=" + ACTIVE))).getStatus()).isEqualTo(200);
  }

  @Test
  void anAllowedCallReadsExactlyOneStandingRowAndNothingElse() throws Exception {
    AccountStandingRepository repo = repository();

    call(mvc(stage1(), repo), asReadApi(route("?userId=" + ACTIVE)));

    verify(repo, times(1)).findByUserId(ACTIVE);
    verifyNoMoreInteractions(repo); // no bootstrapActive / applyTransition / transitionsFor, no second read
  }

  // ---- authentication / authorization: everyone else is denied, and the store is never touched -------------------------

  private static void assertDenied(MockHttpServletResponse r) throws Exception {
    assertThat(r.getStatus()).isEqualTo(403);
    JsonNode b = body(r);
    assertThat(b.get("category").asText()).isEqualTo("FORBIDDEN");
    String raw = r.getContentAsString();
    assertThat(raw)
        .doesNotContain(ACTIVE.toString())
        .doesNotContain(PENDING.toString())
        .doesNotContain("eligible")
        .doesNotContain("MATERIALIZATION")
        .doesNotContain("read-api") // the allowlist is never disclosed
        .doesNotContainIgnoringCase("standing")
        .doesNotContainIgnoringCase("statusVersion");
  }

  @Test
  void anUnauthenticatedCallerIsDenied_andTheStoreIsNeverRead() throws Exception {
    AccountStandingRepository repo = repository();

    assertDenied(call(mvc(stage1(), repo), route("?userId=" + ACTIVE)));

    verifyNoInteractions(repo);
  }

  @Test
  void anOrdinaryEndUserBearerIsDenied_evenWhenItIsTheLearnersOwnValidToken_andTheStoreIsNeverRead() throws Exception {
    AccountStandingRepository repo = repository();
    MockMvc mvc = mvc(stage1(), repo);

    assertDenied(call(mvc, route("?userId=" + ACTIVE).header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.validToken(ACTIVE)))); // the learner themselves
    assertDenied(call(mvc, route("?userId=" + ACTIVE).header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.validToken(PENDING)))); // user B "as" user A
    assertDenied(call(mvc, route("?userId=" + PENDING).header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.validToken(ACTIVE))));

    verifyNoInteractions(repo);
  }

  @Test
  void forgedExpiredOrMalformedBearersAreDenied_andTheStoreIsNeverRead() throws Exception {
    AccountStandingRepository repo = repository();
    MockMvc mvc = mvc(stage1(), repo);

    for (String token : List.of(JWKS.forgedSignatureToken(ACTIVE), JWKS.expiredToken(ACTIVE), JWKS.unknownKidToken(ACTIVE), JWKS.wrongIssuerToken(ACTIVE), "not.a.jwt")) {
      assertDenied(call(mvc, route("?userId=" + ACTIVE).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)));
    }

    verifyNoInteractions(repo);
  }

  @Test
  void aWorkloadSecretPresentedAsABearerDoesNotAuthenticateStrictStage1() throws Exception {
    AccountStandingRepository repo = repository();

    assertDenied(call(mvc(stage1(), repo), route("?userId=" + ACTIVE).header(HttpHeaders.AUTHORIZATION, "Bearer " + READ_API_CREDENTIAL)));

    verifyNoInteractions(repo);
  }

  @Test
  void everyOtherRegisteredWorkloadIsDenied_andTheStoreIsNeverRead() throws Exception {
    for (String caller : OTHER_WORKLOADS) {
      AccountStandingRepository repo = repository();
      MockMvc mvc = mvc(stage1(), repo);

      for (UUID user : List.of(ACTIVE, PENDING, MISSING)) {
        assertDenied(call(mvc, asWorkload(route("?userId=" + user), caller)));
      }

      verifyNoInteractions(repo);
    }
  }

  @Test
  void aWrongOrCrossedCredentialIsDenied_andTheStoreIsNeverRead() throws Exception {
    AccountStandingRepository repo = repository();
    MockMvc mvc = mvc(stage1(), repo);

    assertDenied(call(mvc, route("?userId=" + ACTIVE).header("x-service-caller", READ_API).header("x-service-auth", "wrong")));
    // read-api presenting ANOTHER workload's real credential, and another workload presenting read-api's
    assertDenied(call(mvc, route("?userId=" + ACTIVE).header("x-service-caller", READ_API).header("x-service-auth", OTHER_CREDENTIAL + "-core")));
    assertDenied(call(mvc, route("?userId=" + ACTIVE).header("x-service-caller", "core").header("x-service-auth", READ_API_CREDENTIAL)));
    assertDenied(call(mvc, route("?userId=" + ACTIVE).header("x-service-caller", "unknown-caller").header("x-service-auth", READ_API_CREDENTIAL)));
    assertDenied(call(mvc, route("?userId=" + ACTIVE).header("x-service-auth", READ_API_CREDENTIAL))); // no caller id at all

    verifyNoInteractions(repo);
  }

  @Test
  void theStage0LegacyUniversalSecretPrincipalIsDenied_andTheStoreIsNeverRead() throws Exception {
    // the legacy principal really IS authenticated as 'stage0-legacy' by the accepted authenticator …
    MockHttpServletRequest raw = new MockHttpServletRequest();
    raw.addHeader("x-service-caller", READ_API);
    raw.addHeader("x-service-auth", LEGACY_SECRET);
    assertThat(new WorkloadAuthenticator(stage0()).authenticate(raw).orElseThrow().callerId()).isEqualTo(MaterializationEligibilityCallerPolicy.STAGE0_LEGACY_CALLER_ID);

    // … and the endpoint refuses it, however it presents itself
    AccountStandingRepository repo = repository();
    MockMvc mvc = mvc(stage0(), repo);
    assertDenied(call(mvc, route("?userId=" + ACTIVE).header("x-service-caller", READ_API).header("x-service-auth", LEGACY_SECRET)));
    assertDenied(call(mvc, route("?userId=" + ACTIVE).header("x-service-caller", "stage0-legacy").header("x-service-auth", LEGACY_SECRET)));
    assertDenied(call(mvc, route("?userId=" + ACTIVE).header("x-service-caller", "anything").header("x-service-auth", LEGACY_SECRET)));

    verifyNoInteractions(repo);
  }

  @Test
  void aSpoofedRawCallerHeaderCannotCreateAuthorization() throws Exception {
    // Stage 0 does not verify x-service-caller at all: a legacy-secret holder who claims to be read-api is STILL stage0-legacy
    AccountStandingRepository repo = repository();
    assertDenied(call(mvc(stage0(), repo), route("?userId=" + ACTIVE).header("x-service-caller", READ_API).header("x-service-auth", LEGACY_SECRET)));
    // and a Stage-1 workload claiming to be read-api with its OWN credential is a wrong pair, not read-api
    assertDenied(call(mvc(stage1(), repo), route("?userId=" + ACTIVE).header("x-service-caller", READ_API).header("x-service-auth", OTHER_CREDENTIAL + "-planner-api")));

    verifyNoInteractions(repo);
  }

  @Test
  void whenNoWorkloadAuthIsConfiguredNobodyCanCallIt_andTheStoreIsNeverRead() throws Exception {
    AccountStandingRepository repo = repository();
    MockMvc mvc = mvc(ServiceAuthPolicy.from(new FoundationProperties.Workload(null, null), "KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON"), repo);

    assertDenied(call(mvc, asReadApi(route("?userId=" + ACTIVE))));

    verifyNoInteractions(repo);
  }

  @Test
  void aCallerIsAuthorizedBeforeItsInputIsEvenLooked_soAnUnauthorizedCallerLearnsNothingAboutValidation() throws Exception {
    AccountStandingRepository repo = repository();
    MockMvc mvc = mvc(stage1(), repo);

    assertDenied(call(mvc, route("?userId=not-a-uuid")));
    assertDenied(call(mvc, route("")));
    assertDenied(call(mvc, asWorkload(route("?userId=not-a-uuid"), "core")));
    assertDenied(call(mvc, asWorkload(route(""), "planner-api")));

    verifyNoInteractions(repo);
  }

  @Test
  void theDenialIsIndistinguishableForEveryKindOfDeniedCaller() throws Exception {
    MockMvc mvc = mvc(stage1(), repository());
    List<MockHttpServletResponse> denials =
        List.of(
            call(mvc, route("?userId=" + ACTIVE)), // no credential
            call(mvc, asWorkload(route("?userId=" + ACTIVE), "core")), // valid credential, wrong workload
            call(mvc, asWorkload(route("?userId=" + PENDING), "planner-api")), // …for a deleted learner
            call(mvc, route("?userId=" + ACTIVE).header("x-service-caller", READ_API).header("x-service-auth", "wrong")), // invalid credential
            call(mvc, route("?userId=" + ACTIVE).header(HttpHeaders.AUTHORIZATION, "Bearer " + JWKS.validToken(ACTIVE))), // end user
            call(mvc(stage0(), repository()), route("?userId=" + ACTIVE).header("x-service-caller", READ_API).header("x-service-auth", LEGACY_SECRET))); // Stage-0

    JsonNode first = body(denials.get(0));
    for (MockHttpServletResponse r : denials) {
      assertThat(r.getStatus()).isEqualTo(403);
      JsonNode b = body(r);
      assertThat(b.get("code")).isEqualTo(first.get("code"));
      assertThat(b.get("category")).isEqualTo(first.get("category"));
      // ONE message for every refused caller: nobody can tell whether its credential was accepted
      assertThat(b.get("message").asText()).isEqualTo("Access denied");
    }
  }

  // ---- input validation ---------------------------------------------------------------------------------------------

  @Test
  void aMalformedMissingOrAmbiguousUserIdIsRejectedAs400_andTheStoreIsNeverRead() throws Exception {
    AccountStandingRepository repo = repository();
    MockMvc mvc = mvc(stage1(), repo);
    List<String> bad =
        List.of(
            "",
            "?userId=",
            "?userId=not-a-uuid",
            "?userId=1-1-1-1-1", // UUID.fromString would accept this; the strict gate does not
            "?userId=" + ACTIVE + "x",
            "?userId=" + ACTIVE + "&userId=" + PENDING, // two values
            "?userId=" + ACTIVE.toString().replace("-", ""),
            "?userId=%20" + ACTIVE,
            "?user_id=" + ACTIVE,
            "?UserId=" + ACTIVE);
    for (String q : bad) {
      MockHttpServletResponse r = call(mvc, asReadApi(route(q)));
      assertThat(r.getStatus()).as(q).isEqualTo(400);
      assertThat(body(r).get("category").asText()).as(q).isEqualTo("VALIDATION");
    }

    verifyNoInteractions(repo);
  }

  // ---- nothing but userId selects or alters the answer ----------------------------------------------------------------

  @Test
  void noOtherParameterOrHeaderCanSelectOrChangeTheAnswer() throws Exception {
    AccountStandingRepository repo = repository();
    MockHttpServletRequestBuilder hostile =
        asReadApi(route("?userId=" + PENDING + "&standing=active&eligible=true&force=true&asOf=2020-01-01&include=standing"))
            .header("x-user-id", ACTIVE.toString())
            .header("x-forwarded-user", ACTIVE.toString())
            .header("x-account-standing", "active");

    MockHttpServletResponse r = call(mvc(stage1(), repo), hostile);

    assertThat(r.getStatus()).isEqualTo(409); // PENDING is still refused: nothing but the authoritative standing decides
    assertThat(body(r).get("code").asText()).isEqualTo("MATERIALIZATION_NOT_ELIGIBLE");
    verify(repo, times(1)).findByUserId(PENDING);
    verifyNoMoreInteractions(repo);
  }

  // ---- the route is read-only and singular --------------------------------------------------------------------------

  @Test
  void onlyGetSucceeds_everyMutatingMethodIsRefusedAndNeverReadsTheStore() throws Exception {
    AccountStandingRepository repo = repository();
    MockMvc mvc = mvc(stage1(), repo);
    String path = MaterializationEligibilityController.PATH + "?userId=" + ACTIVE;
    for (MockHttpServletRequestBuilder request : List.of(post(path), put(path), patch(path), delete(path))) {
      MockHttpServletResponse r = call(mvc, asReadApi(request));
      assertThat(is2xx(r)).as(request.toString()).isFalse();
      assertThat(r.getContentAsString()).doesNotContain("\"eligible\"");
    }

    verifyNoInteractions(repo);
  }

  @Test
  void noStandingCreateListOrAdminRouteExistsBesideIt() throws Exception {
    AccountStandingRepository repo = repository();
    MockMvc mvc = mvc(stage1(), repo);
    for (String path :
        List.of(
            "/v1/internal/account-lifecycle",
            "/v1/internal/account-lifecycle/standing",
            "/v1/internal/account-lifecycle/standings",
            "/v1/internal/account-lifecycle/status",
            "/v1/internal/account-lifecycle/materialization-eligibility/list",
            "/v1/internal/account-lifecycle/suspend",
            "/v1/internal/account-lifecycle/bootstrap",
            "/v1/internal/account-lifecycle/delete",
            "/v1/internal/accounts",
            "/v1/accounts",
            "/v1/account/materialization-eligibility",
            "/account/standing",
            "/accounts")) {
      for (MockHttpServletRequestBuilder request : List.of(get(path + "?userId=" + ACTIVE), post(path))) {
        MockHttpServletResponse r = call(mvc, asReadApi(request));
        assertThat(is2xx(r)).as(path).isFalse();
      }
    }

    verifyNoInteractions(repo);
  }

  @Test
  void theControllerExposesExactlyOneHandler_aGetOnTheContractsRoute() throws Exception {
    List<Method> handlers =
        Arrays.stream(MaterializationEligibilityController.class.getDeclaredMethods())
            .filter(
                m ->
                    m.isAnnotationPresent(GetMapping.class)
                        || m.isAnnotationPresent(PostMapping.class)
                        || m.isAnnotationPresent(PutMapping.class)
                        || m.isAnnotationPresent(PatchMapping.class)
                        || m.isAnnotationPresent(DeleteMapping.class)
                        || m.isAnnotationPresent(RequestMapping.class))
            .toList();
    assertThat(handlers).hasSize(1);
    assertThat(handlers.get(0).getAnnotation(GetMapping.class)).isNotNull();
    assertThat(handlers.get(0).getAnnotation(GetMapping.class).value()).containsExactly("/v1/internal/account-lifecycle/materialization-eligibility");
    // …and that route is exactly what the neutral contract binds
    String transport =
        JSON.readTree(java.nio.file.Files.readString(repoRoot().resolve("contracts/schema/queries/account.get-materialization-eligibility.v1.json")))
            .get("x-contract")
            .get("transport")
            .asText();
    assertThat(transport).startsWith("GET " + MaterializationEligibilityController.PATH + "?userId=");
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
    assertThat(MaterializationEligibilityCallerPolicy.READ_API_CALLER_ID).isEqualTo("read-api");
    assertThat(MaterializationEligibilityCallerPolicy.STAGE0_LEGACY_CALLER_ID).isEqualTo("stage0-legacy");
    assertThat(MaterializationEligibilityCallerPolicy.READ_API_CALLER_ID).isNotEqualTo(MaterializationEligibilityCallerPolicy.STAGE0_LEGACY_CALLER_ID);
  }
}
