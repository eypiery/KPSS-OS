package dev.kpssos.platform.knowledgeengine.domain;

import dev.kpssos.platform.knowledgeengine.domain.ecma.EcmaWhitespace;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Port of the Core text primitives the KE determinants share
 * ({@code src/domain/knowledge-engine/validation/rules/rule-helpers.ts}: {@code splitSentences},
 * {@code splitParagraphs}, {@code wordCount}) plus {@code toLocaleLowerCase("tr")}.
 *
 * <p>Every "whitespace" here is the ECMAScript {@code \s} set ({@link EcmaWhitespace}), never
 * Java's. The splits are hand-written scanners with the exact JavaScript {@code split} result
 * shape (no regex, so Java's {@code $}/{@code \s}/trailing-empty differences cannot leak in).
 */
public final class TextSegmentation {

  /**
   * The Core folds case with {@code toLocaleLowerCase("tr")} on purpose (Turkish dotted / dotless
   * I). This is the one deliberate non-ROOT locale in the module: it mirrors that Core call
   * exactly and is never the JVM default locale.
   */
  private static final Locale TURKISH = Locale.forLanguageTag("tr");

  private TextSegmentation() {}

  /** {@code value.toLocaleLowerCase("tr")}. */
  public static String lowerTr(String value) {
    return value.toLowerCase(TURKISH);
  }

  /**
   * {@code text.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => s.length > 0)}: a sentence
   * break is a whitespace run whose preceding character is {@code .}, {@code !} or {@code ?}.
   */
  public static List<String> splitSentences(String text) {
    List<String> raw = new ArrayList<>();
    int length = text.length();
    int segmentStart = 0;
    int q = 0;
    while (q < length) {
      if (q > 0 && isSentenceTerminator(text.charAt(q - 1)) && EcmaWhitespace.isWhitespace(text.charAt(q))) {
        int end = q;
        while (end < length && EcmaWhitespace.isWhitespace(text.charAt(end))) end++;
        raw.add(text.substring(segmentStart, q));
        segmentStart = end;
        q = end;
      } else {
        q++;
      }
    }
    raw.add(text.substring(segmentStart));
    return trimmedNonEmpty(raw);
  }

  /**
   * {@code text.split(/\n\s*\n/).map(p => p.trim()).filter(p => p.length > 0)}: a paragraph
   * break starts at an LF and, the {@code \s*} being greedy, ends just after the LAST LF of the
   * whitespace run that follows it.
   */
  public static List<String> splitParagraphs(String text) {
    List<String> raw = new ArrayList<>();
    int length = text.length();
    int segmentStart = 0;
    int q = 0;
    while (q < length) {
      if (text.charAt(q) == '\n') {
        int runEnd = q + 1;
        int lastLf = -1;
        while (runEnd < length && EcmaWhitespace.isWhitespace(text.charAt(runEnd))) {
          if (text.charAt(runEnd) == '\n') lastLf = runEnd;
          runEnd++;
        }
        if (lastLf != -1) {
          raw.add(text.substring(segmentStart, q));
          segmentStart = lastLf + 1;
          q = lastLf + 1;
          continue;
        }
      }
      q++;
    }
    raw.add(text.substring(segmentStart));
    return trimmedNonEmpty(raw);
  }

  /** {@code sentence.trim().split(/\s+/).filter(w => w.length > 0).length}. */
  public static int wordCount(String sentence) {
    return EcmaWhitespace.countNonWhitespaceRuns(sentence);
  }

  private static boolean isSentenceTerminator(char c) {
    return c == '.' || c == '!' || c == '?';
  }

  private static List<String> trimmedNonEmpty(List<String> raw) {
    List<String> out = new ArrayList<>(raw.size());
    for (String part : raw) {
      String trimmed = EcmaWhitespace.trim(part);
      if (!trimmed.isEmpty()) out.add(trimmed);
    }
    return List.copyOf(out);
  }
}
