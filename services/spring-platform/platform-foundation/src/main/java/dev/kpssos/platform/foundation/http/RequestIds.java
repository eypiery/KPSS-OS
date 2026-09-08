package dev.kpssos.platform.foundation.http;

import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Request-ID / lineage sanitisation, matching the Node {@code request-id.ts} +
 * {@code sanitizeCorrelationId} / {@code sanitizeCausationId} semantics:
 *
 * <ul>
 *   <li>accept a valid inbound value where canonical, otherwise mint a fresh one
 *       (request id) or drop it (correlation / causation);
 *   <li>bound and sanitise every inbound value — a malformed value is never forwarded.
 * </ul>
 */
public final class RequestIds {

  /** {@code x-request-id}: <= 64 chars, {@code [A-Za-z0-9_-]}. Mirrors {@code isValidRequestId}. */
  private static final Pattern REQUEST_ID = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");

  /** Strict bounded lineage token ({@code LineageId}, §O10): 1-64 chars {@code [A-Za-z0-9_-]}. */
  private static final Pattern LINEAGE_ID = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");

  private RequestIds() {}

  public static String resolveRequestId(String inbound) {
    if (inbound == null) {
      return newId();
    }
    String trimmed = inbound.trim();
    return REQUEST_ID.matcher(trimmed).matches() ? trimmed : newId();
  }

  /** Correlation id: a valid strict lineage token, else null (the request id becomes the root). */
  public static String sanitizeCorrelationId(String inbound) {
    if (inbound == null) {
      return null;
    }
    String trimmed = inbound.trim();
    return LINEAGE_ID.matcher(trimmed).matches() ? trimmed : null;
  }

  /** Causation id: a valid strict lineage token, else null. */
  public static String sanitizeCausationId(String inbound) {
    return sanitizeCorrelationId(inbound);
  }

  public static boolean isValidRequestId(String value) {
    return value != null && REQUEST_ID.matcher(value).matches();
  }

  public static String newId() {
    return UUID.randomUUID().toString();
  }
}
