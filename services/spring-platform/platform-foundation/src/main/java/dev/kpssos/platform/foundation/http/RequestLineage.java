package dev.kpssos.platform.foundation.http;

/**
 * Inbound synchronous request lineage (W0-C2), tolerant of absence and never blindly
 * forwarded. Mirrors the Node {@code InboundLineage}: an old caller that sends none of
 * these still gets a valid context — {@code correlationId} falls back to the request id.
 *
 * <p>{@code traceparent} / {@code tracestate} are captured here as raw strings for the log
 * envelope; the active trace is owned by OpenTelemetry, which extracts W3C context itself.
 */
public record RequestLineage(
    String correlationId, String causationId, String traceparent, String tracestate) {

  public static RequestLineage forRoot(String requestId) {
    return new RequestLineage(requestId, null, null, null);
  }
}
