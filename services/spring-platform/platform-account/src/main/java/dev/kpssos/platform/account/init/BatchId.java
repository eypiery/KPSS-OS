package dev.kpssos.platform.account.init;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * A validated, bounded identifier for one initialization batch. It is deterministic, safe for
 * DB storage and structured logging, and is ALWAYS a bound query parameter — never
 * interpolated as a SQL identifier and never a metric label (§O11). The DB column carries the
 * same {@code CHECK} (V005), so a malformed value is rejected at both layers.
 *
 * <p>Grammar: {@code ^[a-z0-9][a-z0-9._-]*$}, 3..64 characters. Lower-case only so a value can
 * never be mistaken for a SQL identifier that needs quoting and never varies by collation.
 */
public record BatchId(String value) {

  private static final Pattern GRAMMAR = Pattern.compile("^[a-z0-9][a-z0-9._-]*$");
  private static final int MIN = 3;
  private static final int MAX = 64;

  public BatchId {
    if (value == null) {
      throw invalid("an initialization batch id is required");
    }
    String trimmed = value.strip();
    if (trimmed.length() < MIN || trimmed.length() > MAX || !GRAMMAR.matcher(trimmed).matches()) {
      throw invalid(
          "an initialization batch id must be 3..64 chars matching ^[a-z0-9][a-z0-9._-]*$");
    }
    value = trimmed;
  }

  /** Parse-or-fail-closed. */
  public static BatchId of(String raw) {
    return new BatchId(raw);
  }

  /** {@code true} when {@code raw} is a well-formed batch id, without constructing one. */
  public static boolean isValid(String raw) {
    if (raw == null) {
      return false;
    }
    String trimmed = raw.strip();
    return trimmed.length() >= MIN
        && trimmed.length() <= MAX
        && GRAMMAR.matcher(trimmed).matches()
        && trimmed.equals(trimmed.toLowerCase(Locale.ROOT));
  }

  private static PlatformException invalid(String message) {
    return new PlatformException(ErrorCategory.VALIDATION, "ACCOUNT_INITIALIZATION_BATCH_ID_INVALID", message);
  }

  @Override
  public String toString() {
    return value;
  }
}
