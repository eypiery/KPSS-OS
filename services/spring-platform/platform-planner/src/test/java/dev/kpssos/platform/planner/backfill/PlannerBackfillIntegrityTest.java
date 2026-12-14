package dev.kpssos.platform.planner.backfill;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.planner.domain.digest.BaselineRowStates;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import dev.kpssos.platform.planner.port.TextDigest;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W8-E — the fail-closed branches of {@link PlannerBackfill#verifyIntegrity} that a corrupted {@code rowSha256} cannot
 * reach: the row digest is computed over the text DIGESTS only (W8-D {@link BaselineRowStates}), so a raw free text that
 * disagrees with its served digest, a repeated row id and an oversize-key digest that is not oversize are each caught by
 * their own guard. Every corrupted row here carries a {@code rowSha256} that matches its row state, proving the guard
 * under test is the only one that refuses it. Synthetic values only.
 */
class PlannerBackfillIntegrityTest {

  static final UUID USER = UUID.fromString("50000000-0000-4000-8000-000000000001");

  static W8eBaselines.Builder valid() {
    W8eBaselines.Builder b = W8eBaselines.learner(USER).positions(1, 4);
    b.day(W8eBaselines.day(USER, b.dayId("d1"), "2026-07-15", 1, "temel", false, "not", "düzeltme", "2026-07-15T18:10:00.500000Z",
        null, W8eBaselines.TS, W8eBaselines.TS));
    b.task(W8eBaselines.task(USER, b.taskId("t1"), b.dayId("d1"), "matematik", "mat-1", "soru_cozumu", "Başlık", 10, "iptal", null, 0,
        0, null, "iptal notu"));
    return b;
  }

  /** Re-signs a day row whose raw text was swapped, so only the raw-vs-digest guard can see the swap. */
  static PlannerDayRow resigned(PlannerDayRow d) {
    PlannerDayRow row = W8eBaselines.withSha(d, BaselineRowStates.of(USER, d).rowSha256());
    assertThat(BaselineRowStates.digestMatches(USER, row)).as("the row digest does not see raw text").isTrue();
    return row;
  }

  static PlannerTaskRow resigned(PlannerTaskRow t) {
    PlannerTaskRow row = W8eBaselines.withSha(t, BaselineRowStates.of(USER, t).rowSha256());
    assertThat(BaselineRowStates.digestMatches(USER, row)).as("the row digest does not see raw text").isTrue();
    return row;
  }

  static PlannerDayRow withTexts(PlannerDayRow d, String note, String editNote) {
    return new PlannerDayRow(d.programDayId(), d.dayDate(), d.dayNumber(), d.phase(), d.isBuffer(), d.isExamDay(), d.isRestDay(), note,
        d.noteDigest(), editNote, d.editNoteDigest(), d.editedAt(), d.closedAt(), d.createdAt(), d.updatedAt(), d.rowSha256());
  }

  static PlannerTaskRow withTexts(PlannerTaskRow t, String title, String cancelNote) {
    return new PlannerTaskRow(t.taskId(), t.programDayId(), t.subjectKey(), t.topicKey(), t.topicKeyOversize(), t.type(), title,
        t.titleDigest(), t.targetQuestions(), t.status(), t.carriedFromTaskId(), t.carryCount(), t.sortOrder(), t.completedAt(),
        cancelNote, t.cancelNoteDigest(), t.createdAt(), t.updatedAt(), t.rowSha256());
  }

  static void refused(LearnerPlannerBaseline b, String message) {
    assertThatThrownBy(() -> PlannerBackfill.verifyIntegrity(b)).isInstanceOf(IllegalStateException.class).hasMessageContaining(message);
  }

  @Test
  void a_valid_baseline_passes() {
    assertThatCode(() -> PlannerBackfill.verifyIntegrity(valid().build())).doesNotThrowAnyException();
  }

  @Test
  void a_raw_day_text_that_does_not_match_its_served_digest_fails_closed() {
    W8eBaselines.Builder note = valid();
    note.days.set(0, resigned(withTexts(note.days.get(0), "başka not", note.days.get(0).editNote())));
    refused(note.build(), "a baseline note does not match its served digest");

    W8eBaselines.Builder edit = valid();
    edit.days.set(0, resigned(withTexts(edit.days.get(0), edit.days.get(0).note(), "düzeltme!")));
    refused(edit.build(), "a baseline editNote does not match its served digest");
  }

  @Test
  void a_raw_task_text_that_does_not_match_its_served_digest_fails_closed() {
    W8eBaselines.Builder title = valid();
    title.tasks.set(0, resigned(withTexts(title.tasks.get(0), "Başka başlık", title.tasks.get(0).cancelNote())));
    refused(title.build(), "a baseline title does not match its served digest");

    W8eBaselines.Builder cancel = valid();
    cancel.tasks.set(0, resigned(withTexts(cancel.tasks.get(0), cancel.tasks.get(0).title(), "iptal notu.")));
    refused(cancel.build(), "a baseline cancelNote does not match its served digest");
  }

  @Test
  void a_repeated_day_or_task_id_fails_closed() {
    W8eBaselines.Builder days = valid();
    days.day(days.days.get(0));
    refused(days.build(), "repeats a program day id");

    W8eBaselines.Builder tasks = valid();
    tasks.task(tasks.tasks.get(0));
    refused(tasks.build(), "repeats a task id");
  }

  @Test
  void an_oversize_topic_key_digest_of_at_most_128_bytes_fails_closed() {
    W8eBaselines.Builder b = valid();
    PlannerTaskRow t = b.tasks.get(0);
    String key = "k".repeat(128);
    PlannerTaskRow notOversize =
        resigned(new PlannerTaskRow(t.taskId(), t.programDayId(), t.subjectKey(), null, PlannerRowDigest.textDigest(key), t.type(),
            t.title(), t.titleDigest(), t.targetQuestions(), t.status(), t.carriedFromTaskId(), t.carryCount(), t.sortOrder(),
            t.completedAt(), t.cancelNote(), t.cancelNoteDigest(), t.createdAt(), t.updatedAt(), t.rowSha256()));
    b.tasks.set(0, notOversize);
    refused(b.build(), "an oversize topic key digest is not longer than 128 code points");

    // 129 code points is oversize and passes
    W8eBaselines.Builder ok = valid();
    ok.tasks.set(0, W8eBaselines.task(USER, ok.taskId("t1"), ok.dayId("d1"), "matematik", "k".repeat(129), "soru_cozumu", "Başlık", 10,
        "iptal", null, 0, 0, null, "iptal notu"));
    assertThat(ok.tasks.get(0).topicKeyOversize()).isEqualTo(new TextDigest(PlannerRowDigest.textDigest("k".repeat(129)).sha256(), 129));
    assertThatCode(() -> PlannerBackfill.verifyIntegrity(ok.build())).doesNotThrowAnyException();
  }
}
