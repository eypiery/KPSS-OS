package dev.kpssos.platform.questionbank.domain;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * RFC 8785 (JCS) canonical JSON for the Question Bank content-hash input, plus the hash itself.
 *
 * <p>The input ({@code QuestionBankPublishedQuestionBody}) holds only objects, arrays, strings and
 * {@code null}, so this writer supports exactly those (plus integral numbers within the IEEE-754 safe
 * range, whose JCS form is the plain decimal); anything else fails closed. Rules, identical to the
 * TypeScript {@code keCanonicalJson} the contract test uses on the same goldens:
 *
 * <ul>
 *   <li>object members sorted by their names as UTF-16 code-unit sequences ({@link String#compareTo}
 *       IS that order); no whitespace;
 *   <li>strings escaped exactly as ECMAScript {@code JSON.stringify}: {@code \"}, {@code \\}, {@code
 *       \b \t \n \f \r}, every other code unit below U+0020 as {@code \}{@code u00xx} (lowercase hex),
 *       everything else literal (U+2028 / U+2029 / U+007F included);
 *   <li>a lone surrogate has no RFC 8785 form and is rejected.
 * </ul>
 *
 * <p>This is a deliberately small, Question-Bank-local writer: the Knowledge Engine canonicalizer is a
 * sibling context's class and may not be depended on (§M28 / {@code QuestionBankArchTest}).
 */
public final class QuestionCanonicalJson {

  private static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;

  private QuestionCanonicalJson() {}

  /** The canonical JSON text of {@code value}. */
  public static String write(Object value) {
    StringBuilder out = new StringBuilder();
    write(value, out);
    return out.toString();
  }

  /** Lowercase hex sha256 of the UTF-8 bytes of {@code canonical}. */
  public static String sha256Hex(String canonical) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(digest.digest(canonical.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException impossible) {
      throw new IllegalStateException("SHA-256 is a mandatory JDK algorithm", impossible);
    }
  }

  private static void write(Object value, StringBuilder out) {
    if (value == null) {
      out.append("null");
    } else if (value instanceof String s) {
      writeString(s, out);
    } else if (value instanceof Map<?, ?> map) {
      TreeMap<String, Object> sorted = new TreeMap<>();
      for (Map.Entry<?, ?> e : map.entrySet()) {
        if (!(e.getKey() instanceof String key)) throw new IllegalArgumentException("canonical JSON: member names must be strings");
        sorted.put(key, e.getValue());
      }
      out.append('{');
      boolean first = true;
      for (Map.Entry<String, Object> e : sorted.entrySet()) {
        if (!first) out.append(',');
        first = false;
        writeString(e.getKey(), out);
        out.append(':');
        write(e.getValue(), out);
      }
      out.append('}');
    } else if (value instanceof List<?> list) {
      out.append('[');
      for (int i = 0; i < list.size(); i++) {
        if (i > 0) out.append(',');
        write(list.get(i), out);
      }
      out.append(']');
    } else if (value instanceof Integer || value instanceof Long) {
      long n = ((Number) value).longValue();
      if (Math.abs(n) > MAX_SAFE_INTEGER) throw new IllegalArgumentException("canonical JSON: integer outside the safe range");
      out.append(n);
    } else {
      throw new IllegalArgumentException("canonical JSON: unsupported value type " + value.getClass().getSimpleName());
    }
  }

  private static void writeString(String s, StringBuilder out) {
    out.append('"');
    for (int i = 0; i < s.length(); i++) {
      char c = s.charAt(i);
      if (Character.isHighSurrogate(c)) {
        if (i + 1 >= s.length() || !Character.isLowSurrogate(s.charAt(i + 1))) {
          throw new IllegalArgumentException("canonical JSON: lone surrogate");
        }
        out.append(c).append(s.charAt(++i));
        continue;
      }
      if (Character.isLowSurrogate(c)) throw new IllegalArgumentException("canonical JSON: lone surrogate");
      switch (c) {
        case '"' -> out.append("\\\"");
        case '\\' -> out.append("\\\\");
        case '\b' -> out.append("\\b");
        case '\t' -> out.append("\\t");
        case '\n' -> out.append("\\n");
        case '\f' -> out.append("\\f");
        case '\r' -> out.append("\\r");
        default -> {
          if (c < 0x20) {
            out.append("\\u00").append(Character.forDigit(c >> 4, 16)).append(Character.forDigit(c & 0xF, 16));
          } else {
            out.append(c);
          }
        }
      }
    }
    out.append('"');
  }
}
