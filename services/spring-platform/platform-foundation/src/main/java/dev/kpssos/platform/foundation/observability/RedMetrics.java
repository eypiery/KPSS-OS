package dev.kpssos.platform.foundation.observability;

import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.metrics.DoubleHistogram;
import io.opentelemetry.api.metrics.LongCounter;
import io.opentelemetry.api.metrics.Meter;

/**
 * RED measurement for the request-serving surface (§O7): Rate + Errors as a counter split
 * by {@code status_class} / {@code outcome}, Duration as a histogram (never average-only).
 * Every label is a bounded dimension (§O11) — {@code route_template}, {@code http.method},
 * {@code status_class}, {@code outcome}. No user id / resource id ever.
 */
public final class RedMetrics {

  private final LongCounter requests;
  private final DoubleHistogram duration;

  public RedMetrics(OpenTelemetry openTelemetry) {
    Meter meter = openTelemetry.getMeter("dev.kpssos.platform.http");
    this.requests =
        meter
            .counterBuilder("http.server.requests")
            .setDescription("HTTP server requests, split by bounded outcome labels")
            .build();
    this.duration =
        meter
            .histogramBuilder("http.server.request.duration")
            .setUnit("ms")
            .setDescription("HTTP server request duration histogram")
            .build();
  }

  public void record(String method, String route, String statusClass, String outcome, long durationMs) {
    Attributes labels =
        Attributes.builder()
            .put("http.method", method)
            .put("route_template", route != null ? route : "unmatched")
            .put("status_class", statusClass)
            .put("outcome", outcome)
            .build();
    requests.add(1, labels);
    duration.record(durationMs, labels);
  }
}
