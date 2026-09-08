package dev.kpssos.platform.foundation.observability;

import io.opentelemetry.api.baggage.propagation.W3CBaggagePropagator;
import io.opentelemetry.api.trace.propagation.W3CTraceContextPropagator;
import io.opentelemetry.context.propagation.TextMapPropagator;

/** W3C Trace Context ({@code traceparent} + {@code tracestate}) + baggage propagation (§O4). */
public final class W3CPropagators {

  private W3CPropagators() {}

  public static TextMapPropagator textMap() {
    return TextMapPropagator.composite(
        W3CTraceContextPropagator.getInstance(), W3CBaggagePropagator.getInstance());
  }
}
