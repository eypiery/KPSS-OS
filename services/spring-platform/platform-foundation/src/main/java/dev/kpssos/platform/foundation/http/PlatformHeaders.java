package dev.kpssos.platform.foundation.http;

/**
 * Wire header names, matching the Node {@code @kpss/contracts} constants so a request
 * crossing BFF -> Node -> Spring keeps one vocabulary (§O14, W0-C2).
 *
 * <ul>
 *   <li>{@code x-request-id} — per-hop request identifier (§O6 request_id).
 *   <li>{@code x-correlation-id} — root-operation lineage, propagated unchanged (§O10).
 *   <li>{@code x-causation-id} — immediate causal parent (§O10). Conceptually distinct
 *       from W3C trace context.
 *   <li>{@code traceparent} / {@code tracestate} — W3C Trace Context, owned by OpenTelemetry.
 * </ul>
 */
public final class PlatformHeaders {

  public static final String REQUEST_ID = "x-request-id";
  public static final String CORRELATION_ID = "x-correlation-id";
  public static final String CAUSATION_ID = "x-causation-id";
  public static final String TRACEPARENT = "traceparent";
  public static final String TRACESTATE = "tracestate";

  private PlatformHeaders() {}
}
