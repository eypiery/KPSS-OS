package dev.kpssos.platform.foundation.http;

import java.util.Optional;

/**
 * Thread-bound access to the current {@link RequestContext}. Populated by
 * {@link RequestLineageFilter} at the very start of a request and cleared in its
 * {@code finally}. Off the request thread (relay / worker), the context is absent and
 * callers fall back to their own lineage.
 */
public final class RequestContextHolder {

  private static final ThreadLocal<RequestContext> CURRENT = new ThreadLocal<>();

  private RequestContextHolder() {}

  static void set(RequestContext context) {
    CURRENT.set(context);
  }

  static void clear() {
    CURRENT.remove();
  }

  public static Optional<RequestContext> current() {
    return Optional.ofNullable(CURRENT.get());
  }

  /** The current request id, or a synthetic {@code "no-request-context"} sentinel off-thread. */
  public static String currentRequestId() {
    RequestContext context = CURRENT.get();
    return context != null ? context.requestId() : "no-request-context";
  }
}
