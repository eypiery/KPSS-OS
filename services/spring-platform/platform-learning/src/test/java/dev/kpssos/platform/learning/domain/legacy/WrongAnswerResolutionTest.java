package dev.kpssos.platform.learning.domain.legacy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.learning.domain.legacy.WrongAnswerResolution.Outcome;
import dev.kpssos.platform.learning.domain.legacy.WrongAnswerResolution.WrongAnswerState;
import org.junit.jupiter.api.Test;

/**
 * W7-D1 (WAVE7_EXECUTION_BRIEF §2 T10) — {@link WrongAnswerResolution}: 2 consecutive {@code hatirladim} → {@code
 * cozuldu}; {@code unuttum} → {@code acik} with the counter reset; raw values kept; the SQL SMALLINT overflow (outside the
 * TS corpus, whose in-memory twin would store 32768) rolls the legacy review back.
 */
class WrongAnswerResolutionTest {

  @Test
  void two_consecutive_hatirladim_resolve_the_wrong_answer() {
    Outcome first = WrongAnswerResolution.afterReview("yanlis", true, new WrongAnswerState(0, "acik"), "hatirladim");
    assertThat(first).isEqualTo(new Outcome(true, new WrongAnswerState(1, "acik")));
    Outcome second = WrongAnswerResolution.afterReview("yanlis", true, first.state(), "hatirladim");
    assertThat(second).isEqualTo(new Outcome(true, new WrongAnswerState(2, "cozuldu")));
  }

  @Test
  void unuttum_reopens_and_resets() {
    assertThat(WrongAnswerResolution.afterReview("yanlis", true, new WrongAnswerState(5, "cozuldu"), "unuttum"))
        .isEqualTo(new Outcome(true, new WrongAnswerState(0, "acik")));
  }

  @Test
  void kismen_unknown_results_konu_items_and_unlinked_items_change_nothing() {
    WrongAnswerState s = new WrongAnswerState(1, "bogus");
    assertThat(WrongAnswerResolution.afterReview("yanlis", true, s, "kismen")).isEqualTo(new Outcome(false, s));
    assertThat(WrongAnswerResolution.afterReview("yanlis", true, s, "")).isEqualTo(new Outcome(false, s));
    assertThat(WrongAnswerResolution.afterReview("konu", true, s, "hatirladim")).isEqualTo(new Outcome(false, s));
    assertThat(WrongAnswerResolution.afterReview("yanlis", false, s, "unuttum")).isEqualTo(new Outcome(false, s));
  }

  @Test
  void an_unknown_status_survives_below_two_and_is_replaced_at_two() {
    assertThat(WrongAnswerResolution.afterReview("yanlis", true, new WrongAnswerState(-3, "arsiv"), "hatirladim").state())
        .isEqualTo(new WrongAnswerState(-2, "arsiv"));
    assertThat(WrongAnswerResolution.afterReview("yanlis", true, new WrongAnswerState(1, ""), "hatirladim").state())
        .isEqualTo(new WrongAnswerState(2, "cozuldu"));
  }

  @Test
  void the_smallint_overflow_of_the_sql_path_rolls_the_review_back() {
    assertThat(WrongAnswerResolution.afterReview("yanlis", true, new WrongAnswerState(32766, "acik"), "hatirladim").state())
        .isEqualTo(new WrongAnswerState(32767, "cozuldu"));
    assertThatThrownBy(
            () -> WrongAnswerResolution.afterReview("yanlis", true, new WrongAnswerState(32767, "cozuldu"), "hatirladim"))
        .isInstanceOf(WrongAnswerResolution.SmallintOverflow.class);
    assertThat(WrongAnswerResolution.afterReview("yanlis", true, new WrongAnswerState(32767, "cozuldu"), "unuttum").state())
        .isEqualTo(new WrongAnswerState(0, "acik"));
  }
}
