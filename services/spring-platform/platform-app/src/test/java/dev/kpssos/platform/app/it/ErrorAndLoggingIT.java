package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/** Structured error taxonomy wire shape + emitted-log secret redaction + request-id propagation. */
@ExtendWith(OutputCaptureExtension.class)
class ErrorAndLoggingIT extends AbstractAppIT {

  @Test
  @SuppressWarnings("unchecked")
  void eachErrorCategoryMapsToTheRightStatusAndSafeShape() {
    record Case(String slug, int status, String code) {}
    for (Case c :
        new Case[] {
          new Case("validation", 400, "BAD_REQUEST"),
          new Case("forbidden", 403, "FORBIDDEN"),
          new Case("not-found", 404, "NOT_FOUND"),
          new Case("conflict", 409, "CONFLICT"),
          new Case("unavailable", 503, "SERVICE_UNAVAILABLE"),
          new Case("internal", 500, "INTERNAL_ERROR"),
        }) {
      ResponseEntity<Map> response = rest.getForEntity(url("/probe/errors/" + c.slug()), Map.class);
      assertThat(response.getStatusCode().value()).as(c.slug()).isEqualTo(c.status());
      Map<String, Object> body = response.getBody();
      assertThat(body.get("code")).isEqualTo(c.code());
      assertThat(body).containsKeys("category", "message", "requestId", "timestamp");
      assertThat(body).doesNotContainKey("stack");
      assertThat(String.valueOf(body)).doesNotContain("dev.kpssos.platform").doesNotContain("java.lang");
      assertThat(response.getHeaders().getFirst("x-request-id")).isNotBlank();
    }
  }

  @Test
  void internalErrorDoesNotDiscloseTheHandlerMessage() {
    ResponseEntity<Map> response = rest.getForEntity(url("/probe/errors/internal"), Map.class);
    assertThat(response.getStatusCode().value()).isEqualTo(500);
    assertThat(response.getBody().get("message")).isEqualTo("Internal server error");
  }

  @Test
  void inboundRequestIdIsEchoedWhenCanonicalAndReplacedWhenNot() {
    HttpHeaders good = new HttpHeaders();
    good.add("x-request-id", "req-canary-123");
    ResponseEntity<Map> ok =
        rest.exchange(url("/probe/errors/validation"), HttpMethod.GET, new HttpEntity<>(good), Map.class);
    assertThat(ok.getHeaders().getFirst("x-request-id")).isEqualTo("req-canary-123");
    assertThat(ok.getBody().get("requestId")).isEqualTo("req-canary-123");

    HttpHeaders bad = new HttpHeaders();
    bad.add("x-request-id", "../etc/passwd and spaces");
    ResponseEntity<Map> replaced =
        rest.exchange(url("/probe/errors/validation"), HttpMethod.GET, new HttpEntity<>(bad), Map.class);
    assertThat(replaced.getHeaders().getFirst("x-request-id")).isNotEqualTo("../etc/passwd and spaces");
    assertThat(replaced.getHeaders().getFirst("x-request-id")).matches("[0-9a-f-]{36}");
  }

  @Test
  void emittedStructuredLogsRedactSecretMarkers(CapturedOutput output) {
    Map<String, Object> fields = new LinkedHashMap<>();
    fields.put("authorization", "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.forged-signature-value");
    fields.put("x-service-auth", "pair-secret-marker-9f8e7d");
    fields.put("note", "postgresql://svc:pw-marker-abc123@db:5432/x and password=hunter2-marker");
    fields.put("safe", "keep-this-value");

    HttpHeaders headers = new HttpHeaders();
    headers.setContentType(MediaType.APPLICATION_JSON);
    ResponseEntity<Void> response =
        rest.exchange(url("/probe/log-canary"), HttpMethod.POST, new HttpEntity<>(fields, headers), Void.class);
    assertThat(response.getStatusCode().value()).isEqualTo(204);

    String logs = output.getAll();
    assertThat(logs).contains("probe.log_canary");
    assertThat(logs).contains("keep-this-value");
    assertThat(logs).doesNotContain("pair-secret-marker-9f8e7d");
    assertThat(logs).doesNotContain("pw-marker-abc123");
    assertThat(logs).doesNotContain("hunter2-marker");
    assertThat(logs).doesNotContain("forged-signature-value");
    assertThat(logs).doesNotContain("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0");
  }

  @Test
  void httpCompletionLogCarriesRouteTemplateNotConcretePathIds(CapturedOutput output) {
    rest.getForEntity(url("/probe/users/" + java.util.UUID.randomUUID() + "/resource"), Map.class);
    String logs = output.getAll();
    assertThat(logs).contains("http.request.completed");
    assertThat(logs).contains("/probe/users/{userId}/resource");
  }
}
