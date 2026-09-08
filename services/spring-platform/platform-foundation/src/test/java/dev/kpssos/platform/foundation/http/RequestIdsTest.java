package dev.kpssos.platform.foundation.http;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class RequestIdsTest {

  @Test
  void validInboundRequestIdIsKept() {
    assertThat(RequestIds.resolveRequestId("req-abc_123")).isEqualTo("req-abc_123");
  }

  @Test
  void absentInboundRequestIdMintsAUuid() {
    String id = RequestIds.resolveRequestId(null);
    assertThat(id).matches("[0-9a-f-]{36}");
  }

  @Test
  void malformedInboundRequestIdIsReplacedNotForwarded() {
    assertThat(RequestIds.resolveRequestId("../etc/passwd")).matches("[0-9a-f-]{36}");
    assertThat(RequestIds.resolveRequestId("x".repeat(65))).matches("[0-9a-f-]{36}");
    assertThat(RequestIds.resolveRequestId("has space")).matches("[0-9a-f-]{36}");
  }

  @Test
  void correlationIdIsSanitisedOrDropped() {
    assertThat(RequestIds.sanitizeCorrelationId("op-42_root")).isEqualTo("op-42_root");
    assertThat(RequestIds.sanitizeCorrelationId("legacy:trace:123")).isNull();
    assertThat(RequestIds.sanitizeCorrelationId(null)).isNull();
  }

  @Test
  void causationIdFollowsTheSameStrictDomain() {
    assertThat(RequestIds.sanitizeCausationId("cmd-1")).isEqualTo("cmd-1");
    assertThat(RequestIds.sanitizeCausationId("nope nope")).isNull();
  }
}
