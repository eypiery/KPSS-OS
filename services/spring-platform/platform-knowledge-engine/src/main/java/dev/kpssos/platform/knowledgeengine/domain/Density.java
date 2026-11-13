package dev.kpssos.platform.knowledgeengine.domain;

import dev.kpssos.platform.knowledgeengine.domain.ecma.EcmaWhitespace;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Port of the Content Spec §11.2 knowledge-density determinant from {@code
 * src/domain/knowledge-engine/density.ts}: the deterministic filler-signature approximation
 * (filler openers + the meta "we will learn" promise), the ≥ 80 % value-adding ratio, the ≤ 1
 * filler limit and exact (normalised) sentence repetition.
 *
 * <p>The meta-promise is Core's {@code /(öğrenece|görece|inceleyece|ele alaca)(ğiz|ksiniz|k)\b/iu}
 * matched by hand, because its {@code /iu} semantics are not Java's: case-insensitivity is
 * ECMAScript simple case folding (so {@code ſ} U+017F matches {@code s} and {@code K} U+212A
 * matches {@code k}, while {@code ı} / {@code İ} match no ASCII letter), and {@code \b} uses the
 * {@code /iu} word set {@code [A-Za-z0-9_]} plus U+017F and U+212A (so {@code ğ}, {@code ı},
 * {@code ş} etc. are NOT word characters and end a word).
 */
public final class Density {

  private Density() {}

  /** §11.2 / §11.5 filler openers (source examples; not claimed complete). */
  public static final List<String> FILLER_SENTENCE_OPENERS =
      List.of("şimdi", "burada", "bu bölümde", "gelin", "hadi", "unutmayalım ki");

  /** §11.2 threshold: value-adding / total ≥ 80 %. */
  public static final double DENSITY_MIN_RATIO = 0.8;

  private static final List<String> PROMISE_STEMS = List.of("öğrenece", "görece", "inceleyece", "ele alaca");
  private static final List<String> PROMISE_ENDINGS = List.of("ğiz", "ksiniz", "k");

  /** Sentence counts and the value-adding ratio (1 for a text with no sentence). */
  public record Measurement(int totalSentences, int fillerSentences, int valueAddingSentences, double ratio) {}

  /** Measures a text with the deterministic filler-signature approximation. */
  public static Measurement measure(String text) {
    List<String> sentences = TextSegmentation.splitSentences(text);
    if (sentences.isEmpty()) return new Measurement(0, 0, 0, 1);
    int filler = 0;
    for (String sentence : sentences) {
      if (isFillerSentence(sentence)) filler++;
    }
    int valueAdding = sentences.size() - filler;
    return new Measurement(sentences.size(), filler, valueAdding, (double) valueAdding / sentences.size());
  }

  /** §11.2(1): value-adding ratio ≥ 80 % (P-02). */
  public static boolean meetsDensityRatio(String text) {
    return measure(text).ratio() >= DENSITY_MIN_RATIO;
  }

  /** §11.2(2): at most one filler sentence. */
  public static boolean meetsFillerLimit(String text) {
    return measure(text).fillerSentences() <= 1;
  }

  /** §11.2(4): an exact repeat of a (trimmed, tr-lowercased, whitespace-collapsed) sentence. */
  public static boolean hasExactRepeatedSentence(String text) {
    Set<String> seen = new HashSet<>();
    for (String sentence : TextSegmentation.splitSentences(text)) {
      String key = EcmaWhitespace.collapseRuns(TextSegmentation.lowerTr(EcmaWhitespace.trim(sentence)), " ");
      if (key.isEmpty()) continue;
      if (!seen.add(key)) return true;
    }
    return false;
  }

  /** The deterministic §11.2 subset: ratio ≥ 80 %, ≤ 1 filler, no exact repeat. */
  public static boolean meetsDensityRequirements(String text) {
    return meetsDensityRatio(text) && meetsFillerLimit(text) && !hasExactRepeatedSentence(text);
  }

  static boolean isFillerSentence(String sentence) {
    String lower = TextSegmentation.lowerTr(EcmaWhitespace.trim(sentence));
    for (String opener : FILLER_SENTENCE_OPENERS) {
      if (lower.startsWith(opener)) return true;
    }
    return containsMetaLearningPromise(lower);
  }

  /** {@code META_LEARNING_PROMISE.test(lower)} — an unanchored search, every alternative tried. */
  static boolean containsMetaLearningPromise(String input) {
    for (int start = 0; start < input.length(); start++) {
      for (String stem : PROMISE_STEMS) {
        int afterStem = matchFolded(input, start, stem);
        if (afterStem < 0) continue;
        for (String ending : PROMISE_ENDINGS) {
          int end = matchFolded(input, afterStem, ending);
          if (end >= 0 && isWordBoundaryAfterWordChar(input, end)) return true;
        }
      }
    }
    return false;
  }

  /** Matches lowercase {@code literal} at {@code from} under /iu folding; the index after it, or -1. */
  private static int matchFolded(String input, int from, String literal) {
    if (from + literal.length() > input.length()) return -1;
    for (int i = 0; i < literal.length(); i++) {
      if (!foldEquals(input.charAt(from + i), literal.charAt(i))) return -1;
    }
    return from + literal.length();
  }

  /**
   * ES /iu canonicalisation for the lowercase pattern letters used here ({@code a c e g i k l n r
   * s y z ö ğ} and space): a character matches itself, its plain uppercase form, and — the only
   * extra simple case folds onto these letters — K (U+212A) for {@code k} and ſ (U+017F) for
   * {@code s}. ı (U+0131) and İ (U+0130) have no simple fold and match nothing but themselves.
   */
  private static boolean foldEquals(char input, char patternLower) {
    if (input == patternLower) return true;
    if (patternLower == 'k' && input == 'K') return true;
    if (patternLower == 's' && input == 'ſ') return true;
    if (patternLower == ' ') return false;
    char upper = switch (patternLower) {
      case 'ö' -> 'Ö';
      case 'ğ' -> 'Ğ';
      default -> (patternLower >= 'a' && patternLower <= 'z') ? (char) (patternLower - 32) : patternLower;
    };
    return input == upper;
  }

  /** {@code \b} right after a word character (every ending ends in {@code z} or {@code k}). */
  private static boolean isWordBoundaryAfterWordChar(String input, int index) {
    return index >= input.length() || !isIuWordChar(input.charAt(index));
  }

  /** The ES {@code /iu} word set: {@code [A-Za-z0-9_]} plus U+017F and U+212A (they fold into it). */
  private static boolean isIuWordChar(char c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == 'ſ' || c == 'K';
  }
}
