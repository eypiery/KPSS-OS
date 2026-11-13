package dev.kpssos.platform.knowledgeengine.domain.ecma;

import java.util.ArrayList;
import java.util.List;

/**
 * The ECMAScript {@code \s} whitespace set and the string operations the Core TypeScript domain
 * builds on it ({@code String.prototype.trim}, {@code split(/\s+/)}, {@code replace(/\s+/g, " ")}).
 *
 * <p>Java's own notions differ and must never be used for parity code: {@code String.trim()}
 * strips {@code <= U+0020} (control characters included), {@code String.strip()} /
 * {@link Character#isWhitespace(int)} exclude NO-BREAK SPACE, FIGURE SPACE and NARROW NO-BREAK
 * SPACE but include U+001C..U+001F, and the regex {@code \s} is ASCII-only. The set here is the
 * explicit ES WhiteSpace + LineTerminator list (ECMA-262 §12.2 / §12.3; the Zs category as of
 * Unicode 15+, unchanged since 6.3): TAB, LF, VT, FF, CR, SPACE, NBSP, U+1680, U+2000..U+200A,
 * U+2028, U+2029, U+202F, U+205F, U+3000 and U+FEFF. Every set member is a BMP code unit, so
 * UTF-16 scanning is exact (a surrogate is never whitespace).
 */
public final class EcmaWhitespace {

  private EcmaWhitespace() {}

  /** {@code true} iff {@code codepoint} is in the ECMAScript {@code \s} set. */
  public static boolean isWhitespace(int codepoint) {
    switch (codepoint) {
      case 0x0009, 0x000A, 0x000B, 0x000C, 0x000D, 0x0020, 0x00A0, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F,
          0x3000, 0xFEFF -> {
        return true;
      }
      default -> {
        return codepoint >= 0x2000 && codepoint <= 0x200A;
      }
    }
  }

  /** {@code String.prototype.trim}: strips ES whitespace from both ends. */
  public static String trim(String value) {
    int start = 0;
    int end = value.length();
    while (start < end && isWhitespace(value.charAt(start))) start++;
    while (end > start && isWhitespace(value.charAt(end - 1))) end--;
    return value.substring(start, end);
  }

  /**
   * {@code value.split(/\s+/)} with JavaScript semantics: a leading whitespace run yields a
   * leading empty string, a trailing run a trailing empty string (Java's {@code split(regex, -1)}
   * shape), and the empty string yields {@code [""]}.
   */
  public static List<String> split(String value) {
    List<String> parts = new ArrayList<>();
    int length = value.length();
    int segmentStart = 0;
    int i = 0;
    while (i < length) {
      if (isWhitespace(value.charAt(i))) {
        int runEnd = i;
        while (runEnd < length && isWhitespace(value.charAt(runEnd))) runEnd++;
        parts.add(value.substring(segmentStart, i));
        segmentStart = runEnd;
        i = runEnd;
      } else {
        i++;
      }
    }
    parts.add(value.substring(segmentStart));
    return parts;
  }

  /** {@code value.replace(/\s+/gu, replacement)}: every maximal whitespace run becomes {@code replacement}. */
  public static String collapseRuns(String value, String replacement) {
    StringBuilder out = new StringBuilder(value.length());
    int i = 0;
    int length = value.length();
    while (i < length) {
      char c = value.charAt(i);
      if (isWhitespace(c)) {
        while (i < length && isWhitespace(value.charAt(i))) i++;
        out.append(replacement);
      } else {
        out.append(c);
        i++;
      }
    }
    return out.toString();
  }

  /** The number of maximal non-whitespace runs ({@code s.trim().split(/\s+/).filter(w => w.length > 0).length}). */
  public static int countNonWhitespaceRuns(String value) {
    int count = 0;
    boolean inRun = false;
    for (int i = 0; i < value.length(); i++) {
      boolean ws = isWhitespace(value.charAt(i));
      if (!ws && !inRun) count++;
      inRun = !ws;
    }
    return count;
  }
}
