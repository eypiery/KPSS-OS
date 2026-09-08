package dev.kpssos.platform.foundation.error;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.Map;

/**
 * The canonical error response body. Compatible in shape with the Node
 * {@code ServiceError.toJSON()}: a stable {@code code}/{@code type}, a safe {@code message},
 * the {@code requestId}, and a timestamp. NEVER a Java stack trace, a SQL fragment, a
 * credential or a business payload.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApiError(
    String code,
    String category,
    String message,
    String requestId,
    String timestamp,
    Map<String, Object> details) {

  public static ApiError of(PlatformException exception, String requestId) {
    return new ApiError(
        exception.code(),
        exception.category().name(),
        exception.getMessage(),
        requestId,
        Instant.now().toString(),
        exception.details().isEmpty() ? null : exception.details());
  }

  public static ApiError internal(String requestId) {
    return new ApiError(
        ErrorCategory.INTERNAL.stableCode(),
        ErrorCategory.INTERNAL.name(),
        "Internal server error",
        requestId,
        Instant.now().toString(),
        null);
  }
}
