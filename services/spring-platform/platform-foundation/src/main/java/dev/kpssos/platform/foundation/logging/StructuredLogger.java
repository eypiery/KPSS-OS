package dev.kpssos.platform.foundation.logging;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.http.RequestContext;
import dev.kpssos.platform.foundation.http.RequestContextHolder;
import io.opentelemetry.api.trace.Span;
import io.opentelemetry.api.trace.SpanContext;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Emits the canonical §O6 structured-log envelope — one JSON object per line — through an
 * SLF4J logger whose Logback pattern is {@code %msg%n}, so the emitted line IS the envelope
 * regardless of the surrounding log configuration. This is the Spring equivalent of the
 * Node {@code JsonLogger}; it does NOT invent a different schema.
 *
 * <p>Every {@code fields} map passes through {@link Redaction} before serialisation. Callers
 * must never place a business payload, a raw token, a DB URL or a user id in {@code fields}
 * (§O6 / §O11 / §O12).
 */
@Component
public class StructuredLogger {

  private static final Logger SINK = LoggerFactory.getLogger("kpss.platform.telemetry");

  private final FoundationProperties properties;
  private final ObjectMapper objectMapper;

  public StructuredLogger(FoundationProperties properties, ObjectMapper objectMapper) {
    this.properties = properties;
    this.objectMapper = objectMapper;
  }

  public void info(String event, String message, Map<String, ?> fields) {
    emit("INFO", event, message, "ok", null, fields);
  }

  public void warn(String event, String message, Map<String, ?> fields) {
    emit("WARN", event, message, "degraded", null, fields);
  }

  public void error(String event, String message, Throwable error, Map<String, ?> fields) {
    emit("ERROR", event, message, "error", error, fields);
  }

  /** Full control — used by the HTTP completion log and error handler. */
  public void emit(
      String level,
      String event,
      String message,
      String outcome,
      Throwable error,
      Map<String, ?> fields) {

    Map<String, Object> envelope = new LinkedHashMap<>();
    envelope.put("timestamp", Instant.now().toString());
    envelope.put("level", level);
    envelope.put("event", event);
    if (message != null) {
      envelope.put("message", message);
    }
    envelope.put("service.name", properties.serviceName());
    envelope.put("service.version", properties.serviceVersion());
    envelope.put("deployment.environment", properties.environment());
    envelope.put("deployment.role", properties.deploymentRole());
    envelope.put("bounded_context", properties.boundedContext());
    envelope.put("runtime", "spring");

    SpanContext spanContext = Span.current().getSpanContext();
    if (spanContext.isValid()) {
      envelope.put("trace_id", spanContext.getTraceId());
      envelope.put("span_id", spanContext.getSpanId());
    }

    RequestContext context = RequestContextHolder.current().orElse(null);
    if (context != null) {
      envelope.put("request_id", context.requestId());
      envelope.put("correlation_id", context.lineage().correlationId());
      if (context.lineage().causationId() != null) {
        envelope.put("causation_id", context.lineage().causationId());
      }
    }

    if (outcome != null) {
      envelope.put("outcome", outcome);
    }
    if (error != null) {
      Map<String, Object> errorFields = new LinkedHashMap<>();
      errorFields.put("category", classify(error));
      errorFields.put("type", error.getClass().getSimpleName());
      envelope.put("error", errorFields);
    }

    if (fields != null && !fields.isEmpty()) {
      @SuppressWarnings("unchecked")
      Map<String, Object> redacted = (Map<String, Object>) Redaction.redact(fields);
      for (Map.Entry<String, Object> entry : redacted.entrySet()) {
        envelope.putIfAbsent(entry.getKey(), entry.getValue());
      }
    }

    String line;
    try {
      line = objectMapper.writeValueAsString(envelope);
    } catch (Exception serialisationFailure) {
      line = "{\"level\":\"ERROR\",\"event\":\"log_envelope_serialisation_failed\",\"runtime\":\"spring\"}";
    }

    switch (level) {
      case "ERROR", "CRITICAL" -> SINK.error(line);
      case "WARN" -> SINK.warn(line);
      case "DEBUG" -> SINK.debug(line);
      default -> SINK.info(line);
    }
  }

  private static String classify(Throwable error) {
    if (error instanceof dev.kpssos.platform.foundation.error.PlatformException platform) {
      return platform.category().name();
    }
    return "INTERNAL";
  }
}
