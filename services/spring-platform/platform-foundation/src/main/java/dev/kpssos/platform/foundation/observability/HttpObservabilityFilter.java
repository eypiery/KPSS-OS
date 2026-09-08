package dev.kpssos.platform.foundation.observability;

import dev.kpssos.platform.foundation.http.RequestContextHolder;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.trace.Span;
import io.opentelemetry.api.trace.SpanKind;
import io.opentelemetry.api.trace.StatusCode;
import io.opentelemetry.api.trace.Tracer;
import io.opentelemetry.context.Context;
import io.opentelemetry.context.Scope;
import io.opentelemetry.context.propagation.TextMapGetter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

/**
 * Per-request HTTP server span + {@code http.request.completed} structured log + RED
 * measurement (§O8 / §O14). W3C {@code traceparent} / {@code tracestate} are extracted so
 * the Spring span joins an upstream trace; the span is made current so downstream
 * foundation work (relay, worker) can propagate it. No user id / business id is ever a
 * span attribute or a metric label (§O11 / §O12).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class HttpObservabilityFilter extends OncePerRequestFilter {

  private static final TextMapGetter<HttpServletRequest> HEADER_GETTER =
      new TextMapGetter<>() {
        @Override
        public Iterable<String> keys(HttpServletRequest carrier) {
          return java.util.Collections.list(carrier.getHeaderNames());
        }

        @Override
        public String get(HttpServletRequest carrier, String key) {
          return carrier == null ? null : carrier.getHeader(key);
        }
      };

  private final OpenTelemetry openTelemetry;
  private final Tracer tracer;
  private final StructuredLogger log;
  private final RedMetrics redMetrics;

  public HttpObservabilityFilter(OpenTelemetry openTelemetry, StructuredLogger log) {
    this.openTelemetry = openTelemetry;
    this.tracer = openTelemetry.getTracer("dev.kpssos.platform.http");
    this.log = log;
    this.redMetrics = new RedMetrics(openTelemetry);
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {

    Context extracted =
        openTelemetry
            .getPropagators()
            .getTextMapPropagator()
            .extract(Context.current(), request, HEADER_GETTER);

    Span span =
        tracer
            .spanBuilder("HTTP " + request.getMethod())
            .setParent(extracted)
            .setSpanKind(SpanKind.SERVER)
            .startSpan();
    span.setAttribute(OtelAttributeKeys.HTTP_REQUEST_METHOD, request.getMethod());
    span.setAttribute(OtelAttributeKeys.URL_PATH, request.getRequestURI());
    span.setAttribute(OtelAttributeKeys.URL_SCHEME, request.getScheme());
    span.setAttribute(OtelAttributeKeys.SERVER_ADDRESS, request.getServerName());

    long startNanos = System.nanoTime();
    Throwable failure = null;
    try (Scope ignored = span.makeCurrent()) {
      chain.doFilter(request, response);
    } catch (Exception e) {
      failure = e;
      span.recordException(e);
      throw e;
    } finally {
      long durationMs = (System.nanoTime() - startNanos) / 1_000_000L;
      int status = response.getStatus();
      String route = routeTemplate(request);
      String statusClass = (status / 100) + "xx";
      String outcome = status >= 500 || failure != null ? "error" : "ok";
      io.opentelemetry.api.trace.SpanContext spanContext = span.getSpanContext();

      span.setAttribute(OtelAttributeKeys.HTTP_RESPONSE_STATUS_CODE, (long) status);
      if (route != null) {
        span.setAttribute(OtelAttributeKeys.HTTP_ROUTE, route);
        span.updateName(request.getMethod() + " " + route);
      }
      if (status >= 500 || failure != null) {
        span.setStatus(StatusCode.ERROR);
      }
      span.end();

      redMetrics.record(request.getMethod(), route, statusClass, outcome, durationMs);

      Map<String, Object> fields = new LinkedHashMap<>();
      if (spanContext.isValid()) {
        fields.put("trace_id", spanContext.getTraceId());
        fields.put("span_id", spanContext.getSpanId());
      }
      fields.put("http.method", request.getMethod());
      fields.put("route_template", route != null ? route : "unmatched");
      fields.put("status_class", statusClass);
      fields.put("http.status_code", status);
      fields.put("duration_ms", durationMs);
      RequestContextHolder.current()
          .ifPresent(
              context -> {
                fields.put("operation", request.getMethod() + " " + (route != null ? route : context.path()));
              });
      log.emit(
          outcome.equals("error") ? "ERROR" : "INFO",
          "http.request.completed",
          null,
          outcome,
          null,
          fields);
    }
  }

  private static String routeTemplate(HttpServletRequest request) {
    Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
    return pattern != null ? pattern.toString() : null;
  }
}
