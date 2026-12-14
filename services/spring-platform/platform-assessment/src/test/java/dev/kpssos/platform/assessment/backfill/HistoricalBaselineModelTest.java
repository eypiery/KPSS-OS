package dev.kpssos.platform.assessment.backfill;

import static dev.kpssos.platform.assessment.backfill.W9hPages.baselineUser;
import static dev.kpssos.platform.assessment.backfill.W9hPages.exam;
import static dev.kpssos.platform.assessment.backfill.W9hPages.user;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

/** W9-H value rules of the baseline model (T7 encodings, exams DDL bounds, keyset page shape). */
class HistoricalBaselineModelTest {

  private static HistoricalExamRecord.SubjectResult subject(String id, String net) {
    return new HistoricalExamRecord.SubjectResult(id, 1, 1, 1, new BigDecimal(net));
  }

  private static HistoricalExamRecord record(
      Integer duration, int total, String type, List<HistoricalExamRecord.SubjectResult> subjects, List<HistoricalExamRecord.TopicResult> topics) {
    return new HistoricalExamRecord(
        W9hPages.exam(1, 1), user(1), LocalDate.parse("2026-06-07"), "", "", type, duration, total, "", Instant.parse("2026-06-07T08:00:00.000001Z"),
        Instant.parse("2026-06-07T08:00:00.000002Z"), subjects, topics);
  }

  @Test
  void nets_are_kept_as_recorded_at_scale_two_and_bounded_by_numeric_5_2() {
    assertThat(subject("s", "7.5").net().toPlainString()).isEqualTo("7.50");
    assertThat(subject("s", "-1.25").net().toPlainString()).isEqualTo("-1.25");
    assertThat(subject("s", "0").net().toPlainString()).isEqualTo("0.00");
    assertThat(subject("s", "999.99").net().toPlainString()).isEqualTo("999.99");
    assertThatThrownBy(() -> subject("s", "7.125")).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> subject("s", "1000")).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> subject("s", "-1000.00")).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void empty_strings_stay_empty_and_microseconds_are_kept() {
    HistoricalExamRecord r = record(null, 120, "genel_deneme", List.of(), List.of());
    assertThat(r.name()).isEmpty();
    assertThat(r.publisher()).isEmpty();
    assertThat(r.note()).isEmpty();
    assertThat(r.durationMin()).isNull();
    assertThat(r.createdAt().getNano()).isEqualTo(1_000);
  }

  @Test
  void ddl_bounds_and_uniqueness_fail_closed() {
    assertThatThrownBy(() -> record(0, 120, "genel_deneme", List.of(), List.of())).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> record(null, 0, "genel_deneme", List.of(), List.of())).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> record(null, 32768, "genel_deneme", List.of(), List.of())).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> record(null, 120, "", List.of(), List.of())).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> record(null, 120, "x".repeat(33), List.of(), List.of())).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> record(null, 120, "genel_deneme", List.of(subject("a", "1"), subject("a", "2")), List.of()))
        .hasMessageContaining("subject appears twice");
    assertThatThrownBy(
            () -> record(null, 120, "genel_deneme", List.of(), List.of(new HistoricalExamRecord.TopicResult("t", 0, 0, 0), new HistoricalExamRecord.TopicResult("t", 1, 0, 0))))
        .hasMessageContaining("topic appears twice");
    assertThatThrownBy(() -> new HistoricalExamRecord.SubjectResult("x".repeat(129), 0, 0, 0, BigDecimal.ZERO)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HistoricalExamRecord.SubjectResult("s", -1, 0, 0, BigDecimal.ZERO)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HistoricalExamRecord.TopicResult("t", 0, 32768, 0)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void a_page_is_strictly_ascending_bounded_and_cursored_on_its_last_user() {
    assertThatThrownBy(() -> new HistoricalBaselinePage(List.of(baselineUser(user(2), 0), baselineUser(user(1), 0)), null))
        .hasMessageContaining("ascending");
    assertThatThrownBy(() -> new HistoricalBaselinePage(List.of(baselineUser(user(1), 0), baselineUser(user(2), 0)), user(1)))
        .hasMessageContaining("last user");
    assertThatThrownBy(() -> new HistoricalBaselinePage(List.of(), user(1))).hasMessageContaining("last user");
    List<HistoricalBaselinePage.User> many = new java.util.ArrayList<>();
    for (int i = 1; i <= 21; i++) many.add(baselineUser(user(i), 0));
    assertThatThrownBy(() -> new HistoricalBaselinePage(many, null)).hasMessageContaining("at most 20");
  }

  @Test
  void a_user_owns_each_of_its_exams_once_and_has_a_non_negative_watermark() {
    HistoricalExamRecord foreign = exam(user(2), W9hPages.exam(2, 1), "2026-01-01", null, null);
    assertThatThrownBy(() -> baselineUser(user(1), 0, foreign)).hasMessageContaining("another user");
    HistoricalExamRecord own = exam(user(1), W9hPages.exam(1, 1), "2026-01-01", null, null);
    assertThatThrownBy(() -> baselineUser(user(1), 0, own, own)).hasMessageContaining("twice");
    assertThatThrownBy(() -> baselineUser(user(1), -1)).hasMessageContaining("negative");
  }
}
