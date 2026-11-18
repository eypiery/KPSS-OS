package dev.kpssos.platform.learning.store;

import java.util.Objects;
import java.util.regex.Pattern;

/** Shared argument checks of the store records (the same shapes V019's CHECKs enforce, failed early and in Java). */
final class StoreValues {

  private static final Pattern SHA256 = Pattern.compile("^[0-9a-f]{64}$");
  private static final Pattern DATE_TOKEN = Pattern.compile("^([0-9]{4}-[0-9]{2}-[0-9]{2}|UNREPRESENTABLE)$");
  private static final Pattern TIMESTAMP_TOKEN =
      Pattern.compile("^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{6}Z|UNREPRESENTABLE)$");

  private StoreValues() {}

  static String sha256(String value, String field) {
    if (value == null || !SHA256.matcher(value).matches()) {
      throw new IllegalArgumentException(field + " must be a lowercase hex sha256");
    }
    return value;
  }

  static String dateToken(String value, String field) {
    if (value == null || !DATE_TOKEN.matcher(value).matches()) {
      throw new IllegalArgumentException(field + " must be a T22 date token");
    }
    return value;
  }

  static String timestampToken(String value, String field) {
    if (value == null || !TIMESTAMP_TOKEN.matcher(value).matches()) {
      throw new IllegalArgumentException(field + " must be a T22 timestamp token");
    }
    return value;
  }

  static String code(String value, int maxCodePoints, String field) {
    Objects.requireNonNull(value, field);
    if (value.codePointCount(0, value.length()) > maxCodePoints) {
      throw new IllegalArgumentException(field + " exceeds " + maxCodePoints + " code points");
    }
    return value;
  }

  static String token(String value, int maxLength, String field) {
    Objects.requireNonNull(value, field);
    if (value.isEmpty() || value.length() > maxLength) {
      throw new IllegalArgumentException(field + " must be 1-" + maxLength + " characters");
    }
    return value;
  }

  static int smallint(int value, String field) {
    if (value < Short.MIN_VALUE || value > Short.MAX_VALUE) {
      throw new IllegalArgumentException(field + " is outside the SMALLINT range");
    }
    return value;
  }

  static void provenance(LearningOrigin origin, java.time.Instant migratedAt) {
    Objects.requireNonNull(origin, "origin");
    if (origin == LearningOrigin.MIGRATION_BASELINE && migratedAt == null) {
      throw new IllegalArgumentException("a MIGRATION_BASELINE row carries migrated_at (§M32)");
    }
  }
}
