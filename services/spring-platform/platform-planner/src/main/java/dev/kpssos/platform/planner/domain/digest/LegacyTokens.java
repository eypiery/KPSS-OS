package dev.kpssos.platform.planner.domain.digest;

import java.util.regex.Pattern;

/**
 * W8-D — the WAVE7 T22 legacy DATE / TIMESTAMPTZ tokens a Planner row state carries (contracts
 * {@code learning-text-digest.ts}: {@code LEARNING_LEGACY_DATE_PATTERN} / {@code LEARNING_LEGACY_TIMESTAMP_PATTERN}).
 *
 * <p>A date token is {@code YYYY-MM-DD} or {@code UNREPRESENTABLE} (BC, a year above 9999, +/-infinity); a timestamp
 * token is {@code YYYY-MM-DDTHH:MM:SS.ffffffZ} or {@code UNREPRESENTABLE}. The token is produced upstream (B's
 * projection, E's mirror reader); this class only validates it, fail closed.
 */
public final class LegacyTokens {

  /** The token of a legacy value with no ISO-8601 form. */
  public static final String UNREPRESENTABLE = "UNREPRESENTABLE";

  private static final Pattern DATE = Pattern.compile("^(?:\\d{4}-\\d{2}-\\d{2}|UNREPRESENTABLE)$");
  private static final Pattern TIMESTAMP =
      Pattern.compile("^(?:\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{6}Z|UNREPRESENTABLE)$");

  private LegacyTokens() {}

  public static boolean isDateToken(String value) {
    return value != null && DATE.matcher(value).matches();
  }

  public static boolean isTimestampToken(String value) {
    return value != null && TIMESTAMP.matcher(value).matches();
  }

  static String requireDate(String value, String field) {
    if (!isDateToken(value)) {
      throw new IllegalArgumentException(field + " is not a T22 legacy date token");
    }
    return value;
  }

  static String requireTimestamp(String value, String field) {
    if (!isTimestampToken(value)) {
      throw new IllegalArgumentException(field + " is not a T22 legacy timestamp token");
    }
    return value;
  }

  static String requireTimestampOrNull(String value, String field) {
    return value == null ? null : requireTimestamp(value, field);
  }
}
