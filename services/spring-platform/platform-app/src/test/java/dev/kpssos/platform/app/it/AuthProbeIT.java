package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;

/** End-to-end auth: Supabase JWKS user identity + M9.5 Stage-1 workload + resource-owner. */
class AuthProbeIT extends AbstractAppIT {

  private HttpHeaders bearer(String token) {
    HttpHeaders headers = new HttpHeaders();
    headers.setBearerAuth(token);
    return headers;
  }

  private ResponseEntity<Map> get(String path, HttpHeaders headers) {
    return rest.exchange(url(path), HttpMethod.GET, new HttpEntity<>(headers), Map.class);
  }

  // ---- Supabase JWKS user identity ------------------------------------------------

  @Test
  void noCredentialIsUnauthenticated() {
    assertThat(get("/probe/whoami", new HttpHeaders()).getStatusCode().value()).isEqualTo(401);
  }

  @Test
  void validSignedJwtAuthenticatesAUserPrincipal() {
    UUID sub = UUID.randomUUID();
    ResponseEntity<Map> response = get("/probe/whoami", bearer(JWKS.validToken(sub)));
    assertThat(response.getStatusCode().value()).isEqualTo(200);
    assertThat(response.getBody().get("kind")).isEqualTo("USER");
    assertThat(response.getBody().get("reference")).isEqualTo("user:" + sub);
  }

  @Test
  void forgedExpiredMissingSubAndNonUuidTokensAreRejected() {
    UUID sub = UUID.randomUUID();
    assertThat(get("/probe/whoami", bearer(JWKS.forgedSignatureToken(sub))).getStatusCode().value()).isEqualTo(401);
    assertThat(get("/probe/whoami", bearer(JWKS.expiredToken(sub))).getStatusCode().value()).isEqualTo(401);
    assertThat(get("/probe/whoami", bearer(JWKS.unknownKidToken(sub))).getStatusCode().value()).isEqualTo(401);
    assertThat(get("/probe/whoami", bearer(JWKS.missingSubToken())).getStatusCode().value()).isEqualTo(401);
    assertThat(get("/probe/whoami", bearer(JWKS.nonUuidSubToken())).getStatusCode().value()).isEqualTo(401);
  }

  // ---- Resource-owner primitive -------------------------------------------------

  @Test
  void resourceOwnerPrimitiveTrustsTheVerifiedSubNotThePathUserId() {
    UUID sub = UUID.randomUUID();
    HttpHeaders headers = bearer(JWKS.validToken(sub));

    // Owner reading their own resource -> allowed.
    assertThat(get("/probe/users/" + sub + "/resource", headers).getStatusCode().value()).isEqualTo(200);

    // Same verified user asking for SOMEONE ELSE's resource via the path -> denied.
    ResponseEntity<Map> denied = get("/probe/users/" + UUID.randomUUID() + "/resource", headers);
    assertThat(denied.getStatusCode().value()).isEqualTo(403);
    assertThat(denied.getBody().get("category")).isEqualTo("FORBIDDEN");
  }

  // ---- M9.5 Stage-1 workload identity -----------------------------------------

  private HttpHeaders workload(String caller, String secret) {
    HttpHeaders headers = new HttpHeaders();
    if (caller != null) {
      headers.add("x-service-caller", caller);
    }
    if (secret != null) {
      headers.add("x-service-auth", secret);
    }
    return headers;
  }

  @Test
  void stage1WorkloadMatrix() {
    assertThat(get("/probe/internal/ping", workload("caller-a", "secret-a")).getStatusCode().value()).isEqualTo(200);
    assertThat(get("/probe/internal/ping", workload("caller-b", "secret-b")).getStatusCode().value()).isEqualTo(200);

    // Bare x-service-auth with no caller header never reaches Stage-1 auth -> no principal -> 403.
    assertThat(get("/probe/internal/ping", workload(null, "secret-a")).getStatusCode().value()).isEqualTo(403);
    assertThat(get("/probe/internal/ping", workload("caller-z", "secret-a")).getStatusCode().value()).isEqualTo(403);
    assertThat(get("/probe/internal/ping", workload("caller-a", "wrong")).getStatusCode().value()).isEqualTo(403);
    assertThat(get("/probe/internal/ping", workload("caller-a", "secret-b")).getStatusCode().value()).isEqualTo(403);
    assertThat(get("/probe/internal/ping", workload("caller-b", "secret-a")).getStatusCode().value()).isEqualTo(403);

    // Authorization: Bearer <service-secret> does not authenticate strict Stage 1 —
    // it is not a workload credential and it is not a valid JWT, so the workload-only
    // endpoint denies it.
    HttpHeaders legacy = new HttpHeaders();
    legacy.setBearerAuth("secret-a");
    assertThat(get("/probe/internal/ping", legacy).getStatusCode().value()).isEqualTo(403);
  }

  @Test
  void aUserJwtCannotReachAWorkloadOnlyEndpoint() {
    ResponseEntity<Map> response = get("/probe/internal/ping", bearer(JWKS.validToken(UUID.randomUUID())));
    assertThat(response.getStatusCode().value()).isEqualTo(403);
  }

  @Test
  void errorBodiesNeverEchoACredentialOrToken() {
    String token = JWKS.forgedSignatureToken(UUID.randomUUID());
    ResponseEntity<Map> response = get("/probe/whoami", bearer(token));
    String body = String.valueOf(response.getBody());
    assertThat(body).doesNotContain(token);
    assertThat(body).doesNotContain("eyJ");
    assertThat(body).doesNotContain("secret-a");
  }
}
