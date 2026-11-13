package dev.kpssos.platform.knowledgeengine.domain;

import dev.kpssos.platform.knowledgeengine.domain.ecma.EcmaWhitespace;
import java.util.List;
import java.util.Optional;
import java.util.function.Predicate;

/**
 * Port of the deterministic Content Spec §11.3 cognitive-load thresholds from {@code
 * src/domain/knowledge-engine/cognitive-load.ts}: ≤ 1 new concept per block, ≤ 7 procedure
 * steps, ≤ 5 sentences per paragraph, ≤ 35 words per sentence (hard) / ≤ 25 (recommended), and
 * the unknown-term count over an injected known-term predicate. Nesting depth stays an honest gap,
 * as in Core.
 */
public final class CognitiveLoad {

  public static final int MAX_NEW_CONCEPTS_PER_BLOCK = 1;
  public static final int MAX_SENTENCES_PER_PARAGRAPH = 5;
  public static final int MAX_WORDS_PER_SENTENCE_RECOMMENDED = 25;
  public static final int MAX_WORDS_PER_SENTENCE_HARD = 35;
  public static final int MAX_PROCEDURE_STEPS = 7;

  private CognitiveLoad() {}

  /** Which §11.3 limit a text breaks first. */
  public enum Violation {
    PARAGRAPH("paragraph"),
    SENTENCE("sentence");

    private final String wire;

    Violation(String wire) {
      this.wire = wire;
    }

    public String wire() {
      return wire;
    }
  }

  public static boolean exceedsNewConceptLimit(int newConceptCount) {
    return newConceptCount > MAX_NEW_CONCEPTS_PER_BLOCK;
  }

  public static boolean exceedsStepLimit(int stepCount) {
    return stepCount > MAX_PROCEDURE_STEPS;
  }

  /** The sentences whose word count exceeds {@code wordLimit}, in order. */
  public static List<String> oversizedSentences(String text, int wordLimit) {
    return TextSegmentation.splitSentences(text).stream().filter(s -> TextSegmentation.wordCount(s) > wordLimit).toList();
  }

  /** §11.3 mandatory: some sentence has more than 35 words. */
  public static boolean exceedsHardSentenceLength(String text) {
    return !oversizedSentences(text, MAX_WORDS_PER_SENTENCE_HARD).isEmpty();
  }

  /** §11.3 recommended: every sentence has at most 25 words. */
  public static boolean withinRecommendedSentenceLength(String text) {
    return oversizedSentences(text, MAX_WORDS_PER_SENTENCE_RECOMMENDED).isEmpty();
  }

  /** §11.3 mandatory compound check (P-04): a paragraph over 5 sentences or a sentence over 35 words. */
  public static boolean violatesParagraphOrSentenceLimits(String text) {
    return firstParagraphOrSentenceViolation(text).isPresent();
  }

  /** The first violation kind, paragraph by paragraph (no paragraph break = the whole text is one). */
  public static Optional<Violation> firstParagraphOrSentenceViolation(String text) {
    List<String> paragraphs = TextSegmentation.splitParagraphs(text);
    List<String> toCheck = paragraphs.isEmpty() ? List.of(text) : paragraphs;
    for (String paragraph : toCheck) {
      List<String> sentences = TextSegmentation.splitSentences(paragraph);
      if (sentences.size() > MAX_SENTENCES_PER_PARAGRAPH) return Optional.of(Violation.PARAGRAPH);
      for (String sentence : sentences) {
        if (TextSegmentation.wordCount(sentence) > MAX_WORDS_PER_SENTENCE_HARD) return Optional.of(Violation.SENTENCE);
      }
    }
    return Optional.empty();
  }

  /**
   * §11.3 "simultaneous unknown terms": splits on ES whitespace, strips {@code . , ; : ! ? ( ) " '},
   * ES-trims, drops empty tokens and counts those {@code isKnownTerm} rejects.
   */
  public static int countUnknownTerms(String sentence, Predicate<String> isKnownTerm) {
    int unknown = 0;
    for (String word : EcmaWhitespace.split(sentence)) {
      String token = EcmaWhitespace.trim(stripPunctuation(word));
      if (!token.isEmpty() && !isKnownTerm.test(token)) unknown++;
    }
    return unknown;
  }

  private static String stripPunctuation(String word) {
    StringBuilder out = new StringBuilder(word.length());
    for (int i = 0; i < word.length(); i++) {
      char c = word.charAt(i);
      switch (c) {
        case '.', ',', ';', ':', '!', '?', '(', ')', '"', '\'' -> {}
        default -> out.append(c);
      }
    }
    return out.toString();
  }
}
