package dev.kpssos.platform.foundation.logging;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Adversarial redaction — synthetic markers must never survive into a structured log field. */
class RedactionTest {

  @Test
  void bearerTokenInAFreeStringIsScrubbed() {
    Object out = Redaction.redact("called with Authorization: Bearer eyJhbGciOiJ.payload.sig here");
    assertThat(out.toString()).doesNotContain("eyJhbGciOiJ.payload.sig");
    assertThat(out.toString()).contains("Bearer [REDACTED]");
  }

  @Test
  void compactJwtAnywhereIsScrubbed() {
    String jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJlLXZhbHVl";
    Object out = Redaction.redact(Map.of("note", "token was " + jwt));
    assertThat(out.toString()).doesNotContain(jwt);
    assertThat(out.toString()).contains("[REDACTED_JWT]");
  }

  @Test
  void postgresUrlPasswordIsScrubbed() {
    Object out = Redaction.redact("postgresql://svc_user:s3cr3t-pw@db.internal:5432/kpss");
    assertThat(out.toString()).doesNotContain("s3cr3t-pw");
    assertThat(out.toString()).contains("svc_user:[REDACTED]@");
  }

  @Test
  void passwordEqualsFragmentIsScrubbed() {
    Object out = Redaction.redact("connect string: host=db password=hunter2 sslmode=require");
    assertThat(out.toString()).doesNotContain("hunter2");
  }

  @Test
  void sensitiveKeysAreMaskedRegardlessOfValue() {
    Map<String, Object> input =
        Map.of(
            "x-service-auth", "pair-secret-value",
            "authorization", "Bearer abc",
            "credential", "svc-b-credential",
            "nested", Map.of("client_secret", "oauth-secret", "safe", "keep-me"));
    @SuppressWarnings("unchecked")
    Map<String, Object> out = (Map<String, Object>) Redaction.redact(input);
    assertThat(out.get("x-service-auth")).isEqualTo(Redaction.PLACEHOLDER);
    assertThat(out.get("authorization")).isEqualTo(Redaction.PLACEHOLDER);
    assertThat(out.get("credential")).isEqualTo(Redaction.PLACEHOLDER);
    @SuppressWarnings("unchecked")
    Map<String, Object> nested = (Map<String, Object>) out.get("nested");
    assertThat(nested.get("client_secret")).isEqualTo(Redaction.PLACEHOLDER);
    assertThat(nested.get("safe")).isEqualTo("keep-me");
  }

  @Test
  void listsAreRedactedElementwise() {
    Object out = Redaction.redact(List.of("Bearer eyJ.a.b", "ordinary", Map.of("secret", "x")));
    assertThat(out.toString()).doesNotContain("eyJ.a.b");
    assertThat(out.toString()).contains("ordinary");
  }
}
