package dev.kpssos.platform.assessment.domain.grading;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.assessment.domain.W9dFixtures;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** W9-D {@code GraderTest} (WAVE9 §4 W9-D, T6): deterministic grading; blank ≠ wrong; the key position never matters. */
class GraderTest {

  private static UUID id(int n) {
    return new UUID(0x9d00000000004000L, 0x8000000000000000L | n);
  }

  /** A question with four options; the key sits at {@code keyIndex}; {@code selectedIndex} null = blank. */
  private static GradableAnswer question(int n, String section, int keyIndex, Integer selectedIndex) {
    List<UUID> options = List.of(id(n * 10 + 1), id(n * 10 + 2), id(n * 10 + 3), id(n * 10 + 4));
    return new GradableAnswer(id(n), section, selectedIndex == null ? null : options.get(selectedIndex), options.get(keyIndex));
  }

  @Test
  void outcomesAreCorrectWrongAndBlankAndBlankIsNeverWrong() {
    UUID key = id(1);
    assertThat(Grader.outcomeOf(key, key)).isEqualTo(Outcome.CORRECT);
    assertThat(Grader.outcomeOf(id(2), key)).isEqualTo(Outcome.WRONG);
    assertThat(Grader.outcomeOf(null, key)).isEqualTo(Outcome.BLANK);

    GradingResult allBlank = Grader.grade(List.of(question(1, "tarih", 0, null), question(2, "tarih", 1, null)), W9dFixtures.KPSS_V1_RULE);
    assertThat(allBlank.sections()).containsExactly(new SectionTally("tarih", 0, 0, 2, new java.math.BigDecimal("0.00")));
    GradingResult allWrong = Grader.grade(List.of(question(1, "tarih", 0, 1), question(2, "tarih", 1, 2)), W9dFixtures.KPSS_V1_RULE);
    assertThat(allWrong.sections()).containsExactly(new SectionTally("tarih", 0, 2, 0, new java.math.BigDecimal("-0.50")));
  }

  @Test
  void sectionsAreTalliedPerSubjectInOrdinalOrderWithTheExactNet() {
    List<GradableAnswer> answers =
        List.of(
            question(1, "turkce", 0, 0), // correct
            question(2, "matematik", 2, 1), // wrong
            question(3, "turkce", 3, 3), // correct
            question(4, "turkce", 1, null), // blank
            question(5, "matematik", 0, 0), // correct
            question(6, "turkce", 2, 0)); // wrong
    GradingResult result = Grader.grade(answers, W9dFixtures.KPSS_V1_RULE);

    assertThat(result.sections())
        .containsExactly(
            new SectionTally("matematik", 1, 1, 0, new java.math.BigDecimal("0.75")),
            new SectionTally("turkce", 2, 1, 1, new java.math.BigDecimal("1.75")));
    assertThat(result.questions())
        .extracting(QuestionOutcome::outcome)
        .containsExactly(Outcome.CORRECT, Outcome.WRONG, Outcome.CORRECT, Outcome.BLANK, Outcome.CORRECT, Outcome.WRONG);
    assertThat(result.questions()).extracting(QuestionOutcome::questionVersionId).containsExactly(id(1), id(2), id(3), id(4), id(5), id(6));
  }

  @Test
  void theKeyPositionAndTheQuestionOrderNeverChangeTheTally() {
    Random random = new Random(20261120L);
    String[] sections = {"cografya", "matematik", "tarih", "turkce"};
    List<int[]> pattern = new ArrayList<>(); // {section, keyIndex, outcome: 0 correct, 1 wrong, 2 blank}
    for (int n = 0; n < 40; n++) pattern.add(new int[] {random.nextInt(4), random.nextInt(4), random.nextInt(3)});

    GradingResult reference = null;
    for (int variant = 0; variant < 5; variant++) {
      List<GradableAnswer> answers = new ArrayList<>();
      for (int n = 0; n < pattern.size(); n++) {
        int[] p = pattern.get(n);
        int keyIndex = (p[1] + variant) % 4; // the key moves to another position in every variant
        Integer selected = null; // blank
        if (p[2] == 0) selected = keyIndex; // correct
        if (p[2] == 1) selected = (keyIndex + 1 + variant % 3) % 4; // wrong, at a position that moves per variant
        answers.add(question(n + 1, sections[p[0]], keyIndex, selected));
      }
      if (variant > 0) Collections.shuffle(answers, random);
      GradingResult result = Grader.grade(answers, W9dFixtures.KPSS_V1_RULE);
      if (reference == null) {
        reference = result;
      } else {
        assertThat(result.sections()).as("variant %d", variant).isEqualTo(reference.sections());
      }
    }
  }

  @Test
  void anEmptyAttemptARepeatedQuestionAndAMissingKeyAreRefused() {
    assertThatThrownBy(() -> Grader.grade(List.of(), W9dFixtures.KPSS_V1_RULE)).isInstanceOf(IllegalArgumentException.class);
    GradableAnswer q = question(1, "tarih", 0, 0);
    assertThatThrownBy(() -> Grader.grade(List.of(q, q), W9dFixtures.KPSS_V1_RULE)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new GradableAnswer(id(1), "tarih", id(2), null)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> Grader.outcomeOf(id(1), null)).isInstanceOf(NullPointerException.class);
  }
}
