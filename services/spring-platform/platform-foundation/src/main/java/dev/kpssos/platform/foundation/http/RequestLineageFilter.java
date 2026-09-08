package dev.kpssos.platform.foundation.http;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Runs first on every request (§O14). Resolves the request id and inbound lineage,
 * echoes {@code x-request-id} / {@code x-correlation-id} on the response, publishes the
 * {@link RequestContext} to the thread + SLF4J MDC, and clears both in {@code finally}.
 *
 * <p>Consistent with the Node {@code HttpServer}: a valid inbound {@code x-request-id} is
 * kept, otherwise a fresh UUID is minted; {@code correlationId} falls back to the request
 * id (the request is its own root); malformed inbound values are dropped, never forwarded.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestLineageFilter extends OncePerRequestFilter {

  static final String MDC_REQUEST_ID = "request_id";
  static final String MDC_CORRELATION_ID = "correlation_id";
  static final String MDC_CAUSATION_ID = "causation_id";

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {

    String requestId = RequestIds.resolveRequestId(request.getHeader(PlatformHeaders.REQUEST_ID));
    String correlationId =
        firstNonNull(
            RequestIds.sanitizeCorrelationId(request.getHeader(PlatformHeaders.CORRELATION_ID)),
            requestId);
    String causationId = RequestIds.sanitizeCausationId(request.getHeader(PlatformHeaders.CAUSATION_ID));

    RequestLineage lineage =
        new RequestLineage(
            correlationId,
            causationId,
            emptyToNull(request.getHeader(PlatformHeaders.TRACEPARENT)),
            emptyToNull(request.getHeader(PlatformHeaders.TRACESTATE)));

    RequestContext context =
        new RequestContext(requestId, lineage, request.getMethod(), request.getRequestURI(), null);

    response.setHeader(PlatformHeaders.REQUEST_ID, requestId);
    response.setHeader(PlatformHeaders.CORRELATION_ID, correlationId);

    RequestContextHolder.set(context);
    MDC.put(MDC_REQUEST_ID, requestId);
    MDC.put(MDC_CORRELATION_ID, correlationId);
    if (causationId != null) {
      MDC.put(MDC_CAUSATION_ID, causationId);
    }
    try {
      chain.doFilter(request, response);
    } finally {
      RequestContextHolder.clear();
      MDC.remove(MDC_REQUEST_ID);
      MDC.remove(MDC_CORRELATION_ID);
      MDC.remove(MDC_CAUSATION_ID);
    }
  }

  private static String firstNonNull(String a, String b) {
    return a != null ? a : b;
  }

  private static String emptyToNull(String value) {
    return value == null || value.isBlank() ? null : value;
  }
}
