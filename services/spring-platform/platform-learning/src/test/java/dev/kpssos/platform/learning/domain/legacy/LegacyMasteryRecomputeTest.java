package dev.kpssos.platform.learning.domain.legacy;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryRecompute.Indeterminate;
import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryRecompute.Reason;
import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryRecompute.RecomputeResult;
import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryRecompute.RecomputeSession;
import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryRecompute.RecomputeSrItem;
import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryRecompute.Recomputed;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * W7-D1 (WAVE7_EXECUTION_BRIEF §1 C7, §2 T10, T20) — {@link LegacyMasteryRecompute} reproduces {@code runCronMastery}'s
 * SQL selection ({@code ORDER BY date DESC, created_at DESC LIMIT 50}; newest-updated konu item) over mirror rows, and
 * answers {@link Indeterminate} exactly where PostgreSQL's choice is not reproducible.
 */
class LegacyMasteryRecomputeTest {

  private static final String TOPIC = "sozcukte-anlam";

  private static RecomputeSession session(String date, String createdAt, int q, int c) {
    return new RecomputeSession(TOPIC, date, createdAt, q, c);
  }

  private static String ts(int second) {
    return String.format("2026-03-01T10:00:%02d.000000Z", second);
  }

  private static RecomputeSrItem konu(String updatedAt, int step, String status) {
    return new RecomputeSrItem("konu", TOPIC, updatedAt, step, status);
  }

  private static Recomputed recomputed(RecomputeResult r) {
    assertThat(r).isInstanceOf(Recomputed.class);
    return (Recomputed) r;
  }

  @Test
  void computes_the_cron_value_from_sessions_and_the_newest_konu_item() {
    RecomputeResult r =
        LegacyMasteryRecompute.recompute(
            TOPIC,
            List.of(session("2026-03-01", ts(1), 10, 7), session("2026-03-02", ts(2), 10, 8)),
            List.of(konu(ts(5), 3, "aktif"), konu(ts(9), 7, "aktif")));
    Recomputed v = recomputed(r);
    assertThat(v.last50AccuracyPct()).isEqualTo(75);
    assertThat(v.srLevelScore()).isEqualTo(60); // newest item: step 7
    assertThat(v.accumulatedQuestions()).isEqualTo(20);
    assertThat(v.masteryScore()).isEqualTo(69); // round(0.625 * 75 + 0.375 * 60) = round(69.375)
    assertThat(v.components().exam()).isNull();
  }

  @Test
  void no_sessions_and_no_item_give_zero_and_kalici_gives_100() {
    assertThat(recomputed(LegacyMasteryRecompute.recompute(TOPIC, List.of(), List.of())).masteryScore()).isZero();
    Recomputed kalici = recomputed(LegacyMasteryRecompute.recompute(TOPIC, List.of(), List.of(konu(ts(1), 30, "kalici"))));
    assertThat(kalici.srLevelScore()).isEqualTo(100);
    assertThat(kalici.masteryScore()).isEqualTo(38); // round(37.5) half-up
  }

  @Test
  void filters_exactly_like_the_sql() {
    List<RecomputeSession> sessions =
        List.of(session("2026-03-01", ts(1), 10, 10), new RecomputeSession("other-topic", "2026-03-01", ts(2), 10, 0));
    List<RecomputeSrItem> items =
        List.of(
            new RecomputeSrItem("yanlis", TOPIC, ts(9), 30, "kalici"),
            new RecomputeSrItem("", TOPIC, ts(9), 30, "kalici"),
            new RecomputeSrItem("konu", null, ts(9), 30, "kalici"),
            new RecomputeSrItem("konu", "other-topic", ts(9), 30, "kalici"),
            konu(ts(1), 1, "aktif"));
    Recomputed v = recomputed(LegacyMasteryRecompute.recompute(TOPIC, sessions, items));
    assertThat(v.last50AccuracyPct()).isEqualTo(100);
    assertThat(v.srLevelScore()).isEqualTo(20);
  }

  @Test
  void the_window_is_the_newest_50_by_date_then_created_at_whatever_the_input_order() {
    List<RecomputeSession> sessions = new ArrayList<>();
    for (int i = 0; i < 50; i++) sessions.add(session("2026-03-02", ts(i), 1, 1)); // newest day: all correct
    sessions.add(session("2026-03-01", ts(59), 100, 0)); // older date, later created_at: outside the window
    Collections.shuffle(sessions, new Random(7));
    Recomputed v = recomputed(LegacyMasteryRecompute.recompute(TOPIC, sessions, List.of()));
    assertThat(v.accumulatedQuestions()).isEqualTo(50);
    assertThat(v.last50AccuracyPct()).isEqualTo(100);
  }

  @Test
  void up_to_50_sessions_need_no_order_so_unrepresentable_keys_are_fine() {
    List<RecomputeSession> sessions =
        List.of(session("UNREPRESENTABLE", "UNREPRESENTABLE", 4, 1), session("2026-03-01", ts(1), 4, 3));
    assertThat(recomputed(LegacyMasteryRecompute.recompute(TOPIC, sessions, List.of())).last50AccuracyPct()).isEqualTo(50);
  }

  @Test
  void more_than_50_sessions_with_an_unrepresentable_key_are_indeterminate() {
    List<RecomputeSession> sessions = new ArrayList<>();
    for (int i = 0; i < 50; i++) sessions.add(session("2026-03-02", ts(i), 1, 1));
    sessions.add(session("UNREPRESENTABLE", ts(1), 1, 0));
    assertThat(LegacyMasteryRecompute.recompute(TOPIC, sessions, List.of()))
        .isEqualTo(new Indeterminate(Reason.UNORDERABLE_SESSION_KEY));
  }

  @Test
  void a_tie_across_the_limit_boundary_is_indeterminate_only_when_the_tied_rows_differ() {
    List<RecomputeSession> base = new ArrayList<>();
    for (int i = 0; i < 49; i++) base.add(session("2026-03-02", ts(i + 1), 1, 1));
    List<RecomputeSession> differing = new ArrayList<>(base);
    differing.add(session("2026-03-01", ts(0), 1, 1));
    differing.add(session("2026-03-01", ts(0), 1, 0));
    assertThat(LegacyMasteryRecompute.recompute(TOPIC, differing, List.of()))
        .isEqualTo(new Indeterminate(Reason.TIE_AT_SESSION_WINDOW_BOUNDARY));

    List<RecomputeSession> identical = new ArrayList<>(base);
    identical.add(session("2026-03-01", ts(0), 1, 1));
    identical.add(session("2026-03-01", ts(0), 1, 1));
    assertThat(recomputed(LegacyMasteryRecompute.recompute(TOPIC, identical, List.of())).accumulatedQuestions()).isEqualTo(50);
  }

  @Test
  void the_newest_konu_item_must_be_unambiguous() {
    assertThat(
            LegacyMasteryRecompute.recompute(TOPIC, List.of(), List.of(konu(ts(5), 3, "aktif"), konu(ts(5), 7, "aktif"))))
        .isEqualTo(new Indeterminate(Reason.AMBIGUOUS_NEWEST_SR_ITEM));
    assertThat(
            recomputed(
                    LegacyMasteryRecompute.recompute(
                        TOPIC, List.of(), List.of(konu(ts(5), 30, "kalici"), konu(ts(5), 1, "kalici"))))
                .srLevelScore())
        .isEqualTo(100);
    assertThat(
            LegacyMasteryRecompute.recompute(
                TOPIC, List.of(), List.of(konu("UNREPRESENTABLE", 3, "aktif"), konu(ts(1), 7, "aktif"))))
        .isEqualTo(new Indeterminate(Reason.AMBIGUOUS_NEWEST_SR_ITEM));
    assertThat(
            recomputed(LegacyMasteryRecompute.recompute(TOPIC, List.of(), List.of(konu("UNREPRESENTABLE", 14, "aktif"))))
                .srLevelScore())
        .isEqualTo(80);
  }

  @Test
  void accuracy_is_the_inline_js_expression() {
    assertThat(LegacyMasteryRecompute.accuracyPct(1, 3)).isEqualTo(33);
    assertThat(LegacyMasteryRecompute.accuracyPct(1, 8)).isEqualTo(13); // 12.5 -> 13
    assertThat(LegacyMasteryRecompute.accuracyPct(5, 0)).isZero();
    assertThat(LegacyMasteryRecompute.accuracyPct(5, -1)).isZero();
  }
}
