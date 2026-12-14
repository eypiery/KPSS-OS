package dev.kpssos.platform.planner.port;

import java.util.Objects;
import java.util.regex.Pattern;

/**
 * The lossless legacy value shapes shared by the Planner port and store records (WAVE7 T19 / T22, WAVE8 T2 / T6), checked
 * early and in Java exactly as V020's CHECKs check them in the database: T22 date / timestamp tokens, bounded raw codes,
 * SMALLINT ranges and lowercase sha256 hex. Tokens stay {@code String}s on purpose: a BC, five-digit-year or infinite
 * legacy date has no {@code LocalDate} / {@code Instant} form and must still be mirrored exactly.
 */
public final class PlannerLegacyValues {

  /** The token of a legacy date / timestamp with no ISO form (BC, a year above 9999, +/-infinity). */
  public static final String UNREPRESENTABLE = "UNREPRESENTABLE";

  /** The longest raw topic / subject key (code points); a longer topic key travels only as its digest (T2). */
  public static final int MAX_KEY_CODE_POINTS = 128;

  /** The longest raw {@code VARCHAR(32)} code ({@code phase}, {@code type}, {@code status}). */
  public static final int MAX_CODE_CODE_POINTS = 32;

  private static final Pattern SHA256 = Pattern.compile("^[0-9a-f]{64}$");
  private static final Pattern DATE_TOKEN = Pattern.compile("^([0-9]{4}-[0-9]{2}-[0-9]{2}|UNREPRESENTABLE)$");
  private static final Pattern TIMESTAMP_TOKEN =
      Pattern.compile("^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{6}Z|UNREPRESENTABLE)$");

  private PlannerLegacyValues() {}

  /** True iff {@code token} is a valid T22 DATE token. */
  public static boolean isDateToken(String token) {
    return token != null && DATE_TOKEN.matcher(token).matches();
  }

  /** True iff {@code token} is a valid T22 TIMESTAMPTZ token (microsecond precision, UTC). */
  public static boolean isTimestampToken(String token) {
    return token != null && TIMESTAMP_TOKEN.matcher(token).matches();
  }

  public static String requireDateToken(String token, String field) {
    if (!isDateToken(token)) {
      throw new IllegalArgumentException(field + " is not a T22 date token");
    }
    return token;
  }

  public static String requireTimestampToken(String token, String field) {
    if (!isTimestampToken(token)) {
      throw new IllegalArgumentException(field + " is not a T22 timestamp token");
    }
    return token;
  }

  /** A nullable timestamp token: {@code null} (SQL NULL) or a valid token. */
  public static String optionalTimestampToken(String token, String field) {
    return token == null ? null : requireTimestampToken(token, field);
  }

  public static String requireSha256(String value, String field) {
    if (value == null || !SHA256.matcher(value).matches()) {
      throw new IllegalArgumentException(field + " must be a lowercase hex sha256");
    }
    return value;
  }

  /** A raw open code of at most {@code maxCodePoints} code points (empty and unknown values included, T22). */
  public static String requireCode(String value, int maxCodePoints, String field) {
    Objects.requireNonNull(value, field);
    if (value.codePointCount(0, value.length()) > maxCodePoints) {
      throw new IllegalArgumentException(field + " exceeds " + maxCodePoints + " code points");
    }
    return value;
  }

  /** A nullable raw open code. */
  public static String optionalCode(String value, int maxCodePoints, String field) {
    return value == null ? null : requireCode(value, maxCodePoints, field);
  }

  public static int requireSmallint(int value, String field) {
    if (value < Short.MIN_VALUE || value > Short.MAX_VALUE) {
      throw new IllegalArgumentException(field + " is outside the SMALLINT range");
    }
    return value;
  }

  public static Integer optionalSmallint(Integer value, String field) {
    return value == null ? null : requireSmallint(value, field);
  }

  /** A short non-blank token of at most {@code maxLength} characters (run keys, details). */
  public static String requireToken(String value, int maxLength, String field) {
    Objects.requireNonNull(value, field);
    if (value.isEmpty() || value.length() > maxLength) {
      throw new IllegalArgumentException(field + " must be 1-" + maxLength + " characters");
    }
    return value;
  }
}
