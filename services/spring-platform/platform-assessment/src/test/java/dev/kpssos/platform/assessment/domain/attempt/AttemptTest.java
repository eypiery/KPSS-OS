package dev.kpssos.platform.assessment.domain.attempt;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.assessment.domain.W9dFixtures;
import dev.kpssos.platform.assessment.domain.grading.GradableAnswer;
import dev.kpssos.platform.assessment.domain.grading.Grader;
import dev.kpssos.platform.assessment.domain.grading.Outcome;
import dev.kpssos.platform.assessment.domain.grading.QuestionOutcome;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** W9-D: the attempt state machine (WAVE9 §4 W9-D, D-W9-6/7). */
class AttemptTest {

  private static final Instant T0 = Instant.parse("2026-11-20T08:00:00Z");

  private static UUID id(int n) {
    return new UUID(0x9a7e000000004000L, 0x8000000000000000L | n);
  }

  private static Attempt start(List<UUID> questions, int max) {
    return Attempt.start(id(9001), id(9002), id(9003), id(9004), id(9005), "a".repeat(64), questions, max, T0);
  }

  private static AttemptFailure failureOf(Runnable action) {
    try {
      action.run();
    } catch (AttemptException e) {
      return e.failure();
    }
    throw new AssertionError("expected an AttemptException");
  }

  @Test
  void startPinsTheExamVersionAndPolicyAndHoldsTheExplicitQuestionOrder() {
    Attempt a = start(List.of(id(3), id(1), id(2)), 120);
    assertThat(a.status()).isEqualTo(AttemptStatus.STARTED);
    assertThat(a.submitted()).isFalse();
    assertThat(a.questionVersionIds()).containsExactly(id(3), id(1), id(2));
    assertThat(a.examVersionId()).isEqualTo(id(9004));
    assertThat(a.scoringPolicyId()).isEqualTo(id(9005));
    assertThat(a.answers()).isEmpty();
    assertThat(a.submittedAt()).isNull();
  }

  @Test
  void theSizeMustBeBetweenOneAndTheExamVersionTotal() {
    assertThat(failureOf(() -> start(List.of(), 120))).isEqualTo(AttemptFailure.ATTEMPT_SIZE_OUT_OF_RANGE);
    List<UUID> full = new ArrayList<>();
    for (int i = 1; i <= 120; i++) full.add(id(i));
    assertThat(start(full, 120).questionCount()).isEqualTo(120);
    List<UUID> over = new ArrayList<>(full);
    over.add(id(121));
    assertThat(failureOf(() -> start(over, 120))).isEqualTo(AttemptFailure.ATTEMPT_SIZE_OUT_OF_RANGE);
    assertThatThrownBy(() -> start(List.of(id(1)), 0)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void aQuestionCannotAppearTwice() {
    assertThat(failureOf(() -> start(List.of(id(1), id(2), id(1)), 120))).isEqualTo(AttemptFailure.DUPLICATE_QUESTION);
  }

  @Test
  void reAnsweringBeforeSubmitReplacesTheAnswerAndBlankIsRecordable() {
    Attempt a = start(List.of(id(1), id(2)), 120);
    Attempt answered = a.answer(id(1), id(101), T0.plusSeconds(1));
    Attempt replaced = answered.answer(id(1), id(102), T0.plusSeconds(2));
    Attempt blanked = replaced.answer(id(2), null, T0.plusSeconds(3));

    assertThat(a.answers()).isEmpty(); // immutable: the original value is unchanged
    assertThat(replaced.answers()).hasSize(1);
    assertThat(replaced.answerFor(id(1)).orElseThrow().selectedOptionId()).isEqualTo(id(102));
    assertThat(replaced.answerFor(id(1)).orElseThrow().answeredAt()).isEqualTo(T0.plusSeconds(2));
    assertThat(blanked.answerFor(id(2)).orElseThrow().blank()).isTrue();
    assertThat(blanked.answers().keySet()).containsExactly(id(1), id(2));
  }

  @Test
  void anAnswerOutsideTheAttemptIsRefused() {
    Attempt a = start(List.of(id(1)), 120);
    assertThat(failureOf(() -> a.answer(id(7), id(101), T0))).isEqualTo(AttemptFailure.QUESTION_NOT_IN_ATTEMPT);
  }

  @Test
  void afterSubmitEveryAnswerAndASecondSubmitAreRefused() {
    Attempt submitted = start(List.of(id(1), id(2)), 120).answer(id(1), id(101), T0).submit(T0.plusSeconds(60));
    assertThat(submitted.status()).isEqualTo(AttemptStatus.SUBMITTED);
    assertThat(submitted.submittedAt()).isEqualTo(T0.plusSeconds(60));

    assertThat(failureOf(() -> submitted.answer(id(2), id(201), T0.plusSeconds(61)))).isEqualTo(AttemptFailure.ATTEMPT_ALREADY_SUBMITTED);
    assertThat(failureOf(() -> submitted.answer(id(1), id(102), T0.plusSeconds(61)))).isEqualTo(AttemptFailure.ATTEMPT_ALREADY_SUBMITTED);
    assertThat(failureOf(() -> submitted.submit(T0.plusSeconds(62)))).isEqualTo(AttemptFailure.ATTEMPT_ALREADY_SUBMITTED);
  }

  @Test
  void rehydrationValidatesTheStoredState() {
    Map<UUID, Answer> foreign = Map.of(id(7), new Answer(id(7), id(701), T0));
    assertThat(
            failureOf(
                () -> new Attempt(id(1), id(2), id(3), id(4), id(5), "h", AttemptStatus.STARTED, List.of(id(1)), foreign, T0, null)))
        .isEqualTo(AttemptFailure.QUESTION_NOT_IN_ATTEMPT);
    assertThatThrownBy(() -> new Attempt(id(1), id(2), id(3), id(4), id(5), "h", AttemptStatus.SUBMITTED, List.of(id(1)), Map.of(), T0, null))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(
            () -> new Attempt(id(1), id(2), id(3), id(4), id(5), "h", AttemptStatus.STARTED, List.of(id(1)), Map.of(), T0, T0))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void unansweredQuestionsGradeAsBlankInPositionOrder() {
    Attempt a = start(List.of(id(1), id(2), id(3)), 120).answer(id(3), id(303), T0).answer(id(1), id(199), T0);
    List<GradableAnswer> gradable = a.toGradable(q -> "tarih", q -> new UUID(q.getMostSignificantBits(), q.getLeastSignificantBits() + 300));

    assertThat(gradable).extracting(GradableAnswer::questionVersionId).containsExactly(id(1), id(2), id(3));
    assertThat(Grader.grade(gradable, W9dFixtures.KPSS_V1_RULE).questions())
        .extracting(QuestionOutcome::outcome)
        .containsExactly(Outcome.WRONG, Outcome.BLANK, Outcome.CORRECT);
  }
}
