package dev.kpssos.platform.questionbank.delivery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.questionbank.domain.QuestionBankGoldens;
import java.nio.file.Files;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * The learner key ban (brief C16) is ONE rule across runtimes: the Spring pattern is character-for-character the
 * TypeScript {@code QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY}, it bites on every answer-material spelling, spares every
 * learner field, and {@link LearnerSafety#requireLearnerSafe} fails closed on a smuggled key at any depth.
 */
class LearnerSafetyTest {

  @Test
  void theSpringBanIsTheTypeScriptBan() throws Exception {
    String ts = Files.readString(QuestionBankGoldens.repoRoot().resolve("packages/contracts/src/question-delivery.ts"));
    Matcher m = Pattern.compile("QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY =\\s*/(.+)/i;").matcher(ts);
    assertThat(m.find()).isTrue();
    assertThat(LearnerSafety.FORBIDDEN_LEARNER_KEY.pattern()).isEqualTo(m.group(1));
    assertThat(LearnerSafety.FORBIDDEN_LEARNER_KEY.flags() & Pattern.CASE_INSENSITIVE).isNotZero();
  }

  @Test
  void itBitesOnAnswerMaterialAndSparesLearnerFields() {
    for (String k :
        List.of(
            "answerKey", "answer_key", "correct", "correctIndex", "correctOptionId", "correctOptionPosition", "correct_answer", "isCorrect",
            "is_correct", "rubric", "unreleasedRationale", "rationaleUnreleased", "answer_rationale", "solutionRef", "solution_steps",
            "gradingPolicy", "explanation", "whyWrong", "why_wrong", "distractor", "distractors", "misconception", "scoringPolicy",
            "CORRECTINDEX")) {
      assertThat(LearnerSafety.FORBIDDEN_LEARNER_KEY.matcher(k).matches()).as(k).isTrue();
    }
    for (String k :
        List.of(
            "questionVersionId", "subject", "stem", "options", "id", "text", "difficulty", "conceptIds", "releasedRationale",
            "rationaleReleasePolicy", "contentHash", "optionIds", "measuredLo", "edges", "publishSequence")) {
      assertThat(LearnerSafety.FORBIDDEN_LEARNER_KEY.matcher(k).matches()).as(k).isFalse();
    }
  }

  @Test
  void theBanIsLocaleIndependent() {
    Locale saved = Locale.getDefault();
    try {
      Locale.setDefault(Locale.forLanguageTag("tr-TR"));
      assertThat(LearnerSafety.FORBIDDEN_LEARNER_KEY.matcher("IS_CORRECT").matches()).isTrue();
      assertThat(LearnerSafety.FORBIDDEN_LEARNER_KEY.matcher("EXPLANATION").matches()).isTrue();
    } finally {
      Locale.setDefault(saved);
    }
  }

  @Test
  void requireLearnerSafeFailsClosedAtAnyDepthWithoutEchoingValues() {
    Map<String, Object> option = new LinkedHashMap<>();
    option.put("id", "x");
    option.put("text", "t");
    option.put("isCorrect", "SECRET-VALUE");
    Map<String, Object> artifact = new LinkedHashMap<>();
    artifact.put("stem", "s");
    artifact.put("options", List.of(option));
    assertThat(LearnerSafety.forbiddenKeys(artifact)).containsExactly("$.options[0].isCorrect");
    assertThatThrownBy(() -> LearnerSafety.requireLearnerSafe(artifact))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("$.options[0].isCorrect")
        .satisfies(e -> assertThat(e.getMessage()).doesNotContain("SECRET-VALUE"));
    Map<String, Object> clean = Map.of("stem", "s", "options", List.of(Map.of("id", "x", "text", "t")));
    assertThat(LearnerSafety.requireLearnerSafe(clean)).isSameAs(clean);
  }
}
