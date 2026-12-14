package dev.kpssos.platform.assessment.backfill;

import static dev.kpssos.platform.assessment.backfill.W9hPages.ATTRIBUTION;
import static dev.kpssos.platform.assessment.backfill.W9hPages.baselineUser;
import static dev.kpssos.platform.assessment.backfill.W9hPages.eligibility;
import static dev.kpssos.platform.assessment.backfill.W9hPages.exam;
import static dev.kpssos.platform.assessment.backfill.W9hPages.mapping;
import static dev.kpssos.platform.assessment.backfill.W9hPages.user;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** W9-H pure service rules (T8): keyset paging, checkpoint resume, eligibility skips, watermark no-op, fail closed. */
class HistoricalBackfillServiceTest {

  private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-11-20T06:00:00.123456789Z"), ZoneOffset.UTC);

  private static List<HistoricalBaselinePage.User> fiveUsers() {
    return List.of(
        baselineUser(user(1), 7, exam(user(1), W9hPages.exam(1, 1), "2026-06-07", "Yayınevi A", null)),
        baselineUser(user(2), 3, exam(user(2), W9hPages.exam(2, 1), "2026-05-10", "", "")),
        baselineUser(user(3), 9), // every exam deleted: listed with exams: []
        baselineUser(user(4), 0, exam(user(4), W9hPages.exam(4, 1), "2026-04-01", null, "not")),
        baselineUser(user(5), 2, exam(user(5), W9hPages.exam(5, 1), "2026-03-01", "B", null)));
  }

  private static HistoricalBackfillService service(HistoricalBaselineSource source, BackfillEligibility eligibility, HistoricalBackfillStore store, int pageSize) {
    return new HistoricalBackfillService(source, eligibility, mapping(), ATTRIBUTION, store, CLOCK, pageSize);
  }

  @Test
  void pages_the_whole_user_set_by_keyset_and_imports_every_eligible_user() {
    W9hPages.ListSource source = new W9hPages.ListSource(fiveUsers());
    W9hPages.MemoryStore store = new W9hPages.MemoryStore();
    BackfillSummary s = service(source, eligibility(Map.of()), store, 2).run("run-1");

    assertThat(s.pages()).isEqualTo(3);
    assertThat(s.usersSeen()).isEqualTo(5);
    assertThat(s.imported()).isEqualTo(5);
    assertThat(s.resultsWritten()).isEqualTo(4);
    assertThat(source.cursors).containsExactly(null, user(2), user(4));
    assertThat(store.results.get(user(3))).isEmpty();
    // the pass reached the end of the source: the key is marked completed (after_user_id cleared)
    assertThat(store.checkpoints.get("run-1")).isEqualTo(new HistoricalBackfillStore.Checkpoint(null, 3, 5, 0));
  }

  @Test
  void a_rerun_at_unchanged_watermarks_writes_no_data() {
    W9hPages.ListSource source = new W9hPages.ListSource(fiveUsers());
    W9hPages.MemoryStore store = new W9hPages.MemoryStore();
    service(source, eligibility(Map.of()), store, 2).run("run-1");
    int writes = store.dataWrites;

    BackfillSummary again = service(source, eligibility(Map.of()), store, 2).run("run-2");
    assertThat(again.wroteNoData()).isTrue();
    assertThat(again.unchanged()).isEqualTo(5);
    assertThat(store.dataWrites).isEqualTo(writes);
  }

  @Test
  void the_same_run_key_resumes_after_its_checkpoint() {
    W9hPages.ListSource source = new W9hPages.ListSource(fiveUsers());
    W9hPages.MemoryStore store = new W9hPages.MemoryStore();
    source.failOnFetch = 2;
    HistoricalBackfillService service = service(source, eligibility(Map.of()), store, 2);
    assertThatThrownBy(() -> service.run("run-k")).hasMessageContaining("simulated source outage");
    assertThat(store.checkpoints.get("run-k").afterUserId()).isEqualTo(user(2));

    source.failOnFetch = -1;
    source.cursors.clear();
    BackfillSummary resumed = service.run("run-k");
    assertThat(source.cursors).containsExactly(user(2), user(4));
    assertThat(resumed.usersSeen()).isEqualTo(3);
    assertThat(resumed.imported()).isEqualTo(3);
    assertThat(store.checkpoints.get("run-k")).isEqualTo(new HistoricalBackfillStore.Checkpoint(null, 3, 5, 0));

    // a completed run key re-run restarts from the first user and is a watermark no-op (0 data writes)
    int writes = store.dataWrites;
    source.cursors.clear();
    BackfillSummary again = service.run("run-k");
    assertThat(source.cursors).containsExactly(null, user(2), user(4));
    assertThat(again.usersSeen()).isEqualTo(5);
    assertThat(again.unchanged()).isEqualTo(5);
    assertThat(again.wroteNoData()).isTrue();
    assertThat(store.dataWrites).isEqualTo(writes);
  }

  @Test
  void a_rerun_of_the_same_completed_run_key_picks_up_a_legacy_deletion_and_a_newly_established_user() {
    W9hPages.MemoryStore store = new W9hPages.MemoryStore();
    List<HistoricalBaselinePage.User> before =
        List.of(
            baselineUser(user(1), 5, exam(user(1), W9hPages.exam(1, 1), "2026-06-07", "A", null), exam(user(1), W9hPages.exam(1, 2), "2026-06-21", "A", null)),
            baselineUser(user(2), 3, exam(user(2), W9hPages.exam(2, 1), "2026-05-10", "B", null)));
    BackfillSummary first =
        service(new W9hPages.ListSource(before), eligibility(Map.of(user(2), BackfillEligibility.Answer.NOT_ESTABLISHED)), store, 20).run("t4-key");
    assertThat(first.imported()).isEqualTo(1);
    assertThat(first.skippedNotEstablished()).isEqualTo(1);
    assertThat(store.results).doesNotContainKey(user(2));

    // legacy deleted exam (1,1) (watermark 5 -> 6) and user 2's standing was established since; SAME run key
    List<HistoricalBaselinePage.User> after =
        List.of(
            baselineUser(user(1), 6, exam(user(1), W9hPages.exam(1, 2), "2026-06-21", "A", null)),
            baselineUser(user(2), 3, exam(user(2), W9hPages.exam(2, 1), "2026-05-10", "B", null)));
    BackfillSummary second = service(new W9hPages.ListSource(after), eligibility(Map.of()), store, 20).run("t4-key");
    assertThat(second.usersSeen()).isEqualTo(2);
    assertThat(second.imported()).isEqualTo(2);
    assertThat(second.resultsDeleted()).isEqualTo(2);
    assertThat(store.results.get(user(1))).extracting(HistoricalExamRecord::id).containsExactly(W9hPages.exam(1, 2));
    assertThat(store.results.get(user(2))).hasSize(1);
  }

  @Test
  void ineligible_and_not_established_users_are_skipped_counted_and_never_written() {
    W9hPages.ListSource source = new W9hPages.ListSource(fiveUsers());
    W9hPages.MemoryStore store = new W9hPages.MemoryStore();
    BackfillSummary s =
        service(source, eligibility(Map.of(user(2), BackfillEligibility.Answer.INELIGIBLE, user(4), BackfillEligibility.Answer.NOT_ESTABLISHED)), store, 20)
            .run("run-e");
    assertThat(s.skippedIneligible()).isEqualTo(1);
    assertThat(s.skippedNotEstablished()).isEqualTo(1);
    assertThat(s.skipped()).isEqualTo(2);
    assertThat(s.imported()).isEqualTo(3);
    assertThat(store.results).doesNotContainKeys(user(2), user(4));
    assertThat(store.checkpoints.get("run-e").skippedIneligible()).isEqualTo(2);
  }

  @Test
  void a_watermark_that_moves_backwards_fails_closed() {
    W9hPages.MemoryStore store = new W9hPages.MemoryStore();
    service(new W9hPages.ListSource(List.of(baselineUser(user(1), 5))), eligibility(Map.of()), store, 20).run("a");
    assertThatThrownBy(() -> service(new W9hPages.ListSource(List.of(baselineUser(user(1), 4))), eligibility(Map.of()), store, 20).run("b"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("backwards");
  }

  @Test
  void a_page_that_does_not_start_after_the_cursor_or_ignores_the_limit_fails_closed() {
    HistoricalBaselineSource rewinding =
        (after, limit) -> new HistoricalBaselinePage(List.of(baselineUser(user(1), 1)), after == null ? user(1) : null);
    assertThatThrownBy(() -> service(rewinding, eligibility(Map.of()), new W9hPages.MemoryStore(), 1).run("r"))
        .hasMessageContaining("does not start after the keyset cursor");

    HistoricalBaselineSource oversized = (after, limit) -> new HistoricalBaselinePage(List.of(baselineUser(user(1), 1), baselineUser(user(2), 1)), null);
    assertThatThrownBy(() -> service(oversized, eligibility(Map.of()), new W9hPages.MemoryStore(), 1).run("o"))
        .hasMessageContaining("larger than the requested limit");
  }

  @Test
  void a_missing_eligibility_answer_or_an_eligibility_failure_propagates() {
    W9hPages.MemoryStore store = new W9hPages.MemoryStore();
    BackfillEligibility unanswered = userId -> null;
    assertThatThrownBy(() -> service(new W9hPages.ListSource(fiveUsers()), unanswered, store, 20).run("n")).isInstanceOf(NullPointerException.class);
    BackfillEligibility broken = userId -> {
      throw new IllegalStateException("account store down");
    };
    assertThatThrownBy(() -> service(new W9hPages.ListSource(fiveUsers()), broken, store, 20).run("n")).hasMessageContaining("account store down");
    assertThat(store.results).isEmpty();
  }

  @Test
  void construction_and_run_keys_are_validated() {
    W9hPages.MemoryStore store = new W9hPages.MemoryStore();
    W9hPages.ListSource source = new W9hPages.ListSource(List.of());
    assertThatThrownBy(() -> service(source, eligibility(Map.of()), store, 0)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> service(source, eligibility(Map.of()), store, 21)).isInstanceOf(IllegalArgumentException.class);
    HistoricalBackfillService ok = service(source, eligibility(Map.of()), store, 20);
    assertThatThrownBy(() -> ok.run(" ")).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> ok.run("x".repeat(201))).isInstanceOf(IllegalArgumentException.class);
    assertThat(ok.run("empty").usersSeen()).isZero();
  }

  @Test
  void the_attribution_never_answers_null() {
    BaselineAttribution broken = new BaselineAttribution(W9hPages.EXAM_VERSION, u -> null);
    assertThatThrownBy(() -> broken.preparationId(UUID.randomUUID())).isInstanceOf(IllegalStateException.class);
  }
}
