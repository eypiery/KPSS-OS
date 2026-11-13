package dev.kpssos.platform.questionbank.domain;

/**
 * Text rules with EXACTLY the JSON Schema / ECMAScript semantics the contracts use, so the Spring
 * domain and the TypeScript predicates (and Ajv) agree on every draft:
 *
 * <ul>
 *   <li>a length is a count of Unicode code points ({@code minLength} / {@code maxLength});
 *   <li>"non-blank" is the schema {@code "pattern": "\\S"}: at least one code point OUTSIDE the
 *       ECMAScript {@code \s} set (WhiteSpace + LineTerminator: TAB, LF, VT, FF, CR, SPACE, NBSP,
 *       U+1680, U+2000–U+200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF). {@link
 *       String#isBlank()} is NOT used: the JDK whitespace set differs (it excludes NBSP and U+FEFF).
 * </ul>
 */
public final class EcmaText {

  private EcmaText() {}

  public static boolean isEcmaWhitespace(int cp) {
    return switch (cp) {
      case 0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0xA0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF -> true;
      default -> cp >= 0x2000 && cp <= 0x200A;
    };
  }

  /** True iff {@code value} contains a code point outside the ECMAScript {@code \s} set. */
  public static boolean isNonBlank(String value) {
    return value != null && value.codePoints().anyMatch(cp -> !isEcmaWhitespace(cp));
  }

  public static int codePointLength(String value) {
    return value.codePointCount(0, value.length());
  }

  /**
   * True iff {@code value} holds U+0000 or a lone surrogate — neither can be stored in PostgreSQL text /
   * jsonb, and RFC 8785 has no form for them (the TypeScript predicate refuses the same).
   */
  public static boolean hasUnstorable(String value) {
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if (c == 0) return true;
      if (Character.isHighSurrogate(c)) {
        if (i + 1 >= value.length() || !Character.isLowSurrogate(value.charAt(i + 1))) return true;
        i++;
      } else if (Character.isLowSurrogate(c)) {
        return true;
      }
    }
    return false;
  }

  /**
   * True iff {@code value} is a storable string of {@code min..max} code points (and non-blank when
   * asked).
   */
  public static boolean isText(String value, int min, int max, boolean nonBlank) {
    if (value == null || hasUnstorable(value)) return false;
    int len = codePointLength(value);
    return len >= min && len <= max && (!nonBlank || isNonBlank(value));
  }
}
