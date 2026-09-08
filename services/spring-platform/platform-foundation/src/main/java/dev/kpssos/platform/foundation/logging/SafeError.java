package dev.kpssos.platform.foundation.logging;

/**
 * The single sanitiser applied at every <b>durable</b> failure-storage boundary
 * ({@code platform_work_queue.last_error}, {@code platform_outbox.last_error}) and before
 * any operational log line (§M9.6 R5 — M96-WORK-ERROR-SECRET-LEAK /
 * M96-OUTBOX-ERROR-SECRET-LEAK).
 *
 * <p>Defense in depth: callers already pass a "safe" string, but the storage method never
 * trusts that — it runs {@link Redaction#redactString} (bearer / compact JWT / Postgres
 * URL credential / {@code password=} scrubbers) and then bounds the length. A raw
 * exception object is never serialised.
 */
public final class SafeError {

  public static final int DEFAULT_MAX_LENGTH = 500;

  private SafeError() {}

  /** Sanitise + bound to {@link #DEFAULT_MAX_LENGTH}. */
  public static String forStorage(Object error) {
    return forStorage(error, DEFAULT_MAX_LENGTH);
  }

  public static String forStorage(Object error, int maxLength) {
    if (error == null) {
      return null;
    }
    String raw;
    if (error instanceof Throwable throwable) {
      // class name + first-line message only — NEVER the stack trace.
      String message = throwable.getMessage();
      String firstLine = message == null ? null : message.split("\\R", 2)[0];
      raw = throwable.getClass().getSimpleName() + (firstLine != null ? ": " + firstLine : "");
    } else {
      raw = String.valueOf(error);
    }
    String redacted = Redaction.redactString(raw);
    if (redacted == null) {
      return null;
    }
    return redacted.length() > maxLength ? redacted.substring(0, maxLength) : redacted;
  }
}
