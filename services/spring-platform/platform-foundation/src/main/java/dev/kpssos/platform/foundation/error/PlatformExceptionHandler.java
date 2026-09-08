package dev.kpssos.platform.foundation.error;

import dev.kpssos.platform.foundation.http.PlatformHeaders;
import dev.kpssos.platform.foundation.http.RequestContextHolder;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * Maps every foundation error to the canonical {@link ApiError} wire shape with the correct
 * HTTP status and the request id echoed back. A stack trace or secret is never exposed;
 * only a server fault ({@link ErrorCategory#isServerFault()}) is logged at ERROR with the
 * cause — expected validation / auth denials are logged at INFO/WARN (§O13).
 */
@RestControllerAdvice
public class PlatformExceptionHandler {

  private final StructuredLogger log;

  public PlatformExceptionHandler(StructuredLogger log) {
    this.log = log;
  }

  @ExceptionHandler(PlatformException.class)
  public ResponseEntity<ApiError> handlePlatform(PlatformException exception) {
    String requestId = RequestContextHolder.currentRequestId();
    if (exception.category() == ErrorCategory.INTERNAL) {
      // The only category whose detail is never client-facing (§O13).
      log.error("request.failed", exception.getMessage(), exception, Map.of("code", exception.code()));
      return respond(exception.category().httpStatus(), requestId, ApiError.internal(requestId));
    }
    ApiError body = ApiError.of(exception, requestId);
    if (exception.category().isServerFault()) {
      log.error("request.degraded", exception.getMessage(), exception, Map.of("code", exception.code()));
    } else {
      log.emit("WARN", "request.rejected", exception.getMessage(), "error", null, Map.of("code", exception.code()));
    }
    return respond(exception.category().httpStatus(), requestId, body);
  }

  @ExceptionHandler({MethodArgumentNotValidException.class, HttpMessageNotReadableException.class})
  public ResponseEntity<ApiError> handleBadRequest(Exception exception) {
    String requestId = RequestContextHolder.currentRequestId();
    ValidationException wrapped = new ValidationException("Request body is invalid or malformed.");
    log.emit("WARN", "request.rejected", wrapped.getMessage(), "error", null, Map.of("code", wrapped.code()));
    return respond(HttpStatus.BAD_REQUEST, requestId, ApiError.of(wrapped, requestId));
  }

  /**
   * An unmapped route. Spring Boot 3.2+ raises {@link NoResourceFoundException} for a
   * request that matches no handler (and {@link NoHandlerFoundException} when explicit
   * no-handler exceptions are enabled). Both are a plain {@code 404} — never a {@code 500}
   * that would disclose an internal fault (§M9.6 R4: a fenced-off probe route must be
   * indistinguishable from any other route that does not exist).
   */
  @ExceptionHandler({NoHandlerFoundException.class, NoResourceFoundException.class})
  public ResponseEntity<ApiError> handleNotFound(Exception exception) {
    String requestId = RequestContextHolder.currentRequestId();
    NotFoundException wrapped = new NotFoundException("Route not found.");
    return respond(HttpStatus.NOT_FOUND, requestId, ApiError.of(wrapped, requestId));
  }

  @ExceptionHandler(Exception.class)
  public ResponseEntity<ApiError> handleUnexpected(Exception exception) {
    String requestId = RequestContextHolder.currentRequestId();
    log.error("request.unhandled", "Unhandled exception", exception, Map.of());
    return respond(HttpStatus.INTERNAL_SERVER_ERROR, requestId, ApiError.internal(requestId));
  }

  private static ResponseEntity<ApiError> respond(HttpStatus status, String requestId, ApiError body) {
    HttpHeaders headers = new HttpHeaders();
    headers.set(PlatformHeaders.REQUEST_ID, requestId);
    return ResponseEntity.status(status).headers(headers).body(body);
  }
}
