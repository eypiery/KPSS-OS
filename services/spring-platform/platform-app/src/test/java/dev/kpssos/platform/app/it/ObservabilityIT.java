package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import io.opentelemetry.sdk.trace.data.SpanData;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;

/** Real OpenTelemetry instrumentation: HTTP server spans, W3C trace continuity, safe labels. */
class ObservabilityIT extends AbstractAppIT {

  @BeforeEach
  void resetTelemetry() {
    spanExporter.reset();
  }

  @Test
  void serverSpanJoinsAnUpstreamTraceAndCarriesRouteMetadata() {
    String traceId = randomHex(32);
    String parentSpanId = randomHex(16);
    HttpHeaders headers = new HttpHeaders();
    headers.add("traceparent", "00-" + traceId + "-" + parentSpanId + "-01");
    headers.add("tracestate", "kpss=abc123");

    rest.exchange(url("/health/live"), HttpMethod.GET, new HttpEntity<>(headers), Map.class);

    List<SpanData> spans = awaitSpans(1);
    SpanData serverSpan =
        spans.stream()
            .filter(s -> s.getKind() == io.opentelemetry.api.trace.SpanKind.SERVER)
            .findFirst()
            .orElseThrow();

    assertThat(serverSpan.getTraceId()).isEqualTo(traceId);
    assertThat(serverSpan.getParentSpanContext().getSpanId()).isEqualTo(parentSpanId);
    assertThat(serverSpan.getName()).isEqualTo("GET /health/live");
    assertThat(serverSpan.getAttributes().asMap().toString()).contains("http.request.method");
    assertThat(serverSpan.getAttributes().asMap().toString()).contains("http.route");
  }

  @Test
  void spanAttributesNeverCarryAUserIdOrCredential() {
    UUID sub = UUID.randomUUID();
    HttpHeaders headers = new HttpHeaders();
    headers.setBearerAuth(JWKS.validToken(sub));
    rest.exchange(url("/probe/whoami"), HttpMethod.GET, new HttpEntity<>(headers), Map.class);

    List<SpanData> spans = awaitSpans(1);
    String allAttributes =
        spans.stream().map(s -> s.getAttributes().asMap().toString()).reduce("", String::concat);
    assertThat(allAttributes).doesNotContain(sub.toString());
    assertThat(allAttributes).doesNotContain("Bearer");
    assertThat(allAttributes).doesNotContain("eyJ");
  }

  @Test
  void redMetricsUseOnlyBoundedLabels() {
    rest.getForEntity(url("/probe/users/" + UUID.randomUUID() + "/resource"), Map.class);

    var metrics = metricReader.collectAllMetrics();
    assertThat(metrics).isNotEmpty();
    boolean sawRequestMetric = false;
    for (var metric : metrics) {
      if (!metric.getName().startsWith("http.server")) {
        continue;
      }
      sawRequestMetric = true;
      String points = metric.getData().getPoints().toString();
      // Bounded dimensions only (§O11) — the route TEMPLATE, never a concrete uuid path.
      assertThat(points).doesNotContainPattern("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}");
      assertThat(points).contains("route_template");
    }
    assertThat(sawRequestMetric).isTrue();
  }

  private List<SpanData> awaitSpans(int atLeast) {
    for (int i = 0; i < 40; i++) {
      List<SpanData> spans = spanExporter.getFinishedSpanItems();
      if (spans.size() >= atLeast) {
        return spans;
      }
      try {
        Thread.sleep(50);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
    }
    return spanExporter.getFinishedSpanItems();
  }

  private static String randomHex(int chars) {
    StringBuilder sb = new StringBuilder();
    String hex = "0123456789abcdef";
    java.util.Random random = new java.util.Random();
    for (int i = 0; i < chars; i++) {
      sb.append(hex.charAt(random.nextInt(16)));
    }
    // Trace/span ids must not be all-zero.
    if (sb.toString().chars().allMatch(c -> c == '0')) {
      sb.setCharAt(0, '1');
    }
    return sb.toString();
  }
}
