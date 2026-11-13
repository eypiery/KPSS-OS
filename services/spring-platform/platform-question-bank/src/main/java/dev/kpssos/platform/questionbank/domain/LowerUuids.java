package dev.kpssos.platform.questionbank.domain;

import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The contract {@code QuestionBankLowerUuid}: the canonical LOWERCASE hyphenated text form only.
 * {@link UUID#fromString(String)} alone is NOT used for parsing because it also accepts uppercase and
 * non-canonical spellings; Question Bank ids are hashed and sorted as text, so exactly one spelling is
 * allowed (uppercase is rejected, never lower-cased into validity).
 */
public final class LowerUuids {

  private static final Pattern LOWER_UUID = Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");

  private LowerUuids() {}

  public static boolean isLowerUuid(String value) {
    return value != null && LOWER_UUID.matcher(value).matches();
  }

  /**
   * Parses a canonical lowercase UUID.
   *
   * @throws QuestionBankCommandException VALIDATION_FAILED naming {@code field} otherwise
   */
  public static UUID parse(String value, String field) {
    if (!isLowerUuid(value)) {
      throw QuestionBankCommandException.validation(field + " must be a lowercase UUID");
    }
    return UUID.fromString(value);
  }
}
