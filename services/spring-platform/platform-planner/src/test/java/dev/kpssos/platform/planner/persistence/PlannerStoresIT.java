package dev.kpssos.platform.planner.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.planner.PlannerProvisioning;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import dev.kpssos.platform.planner.port.TextDigest;
import dev.kpssos.platform.planner.store.PlannerBackfillStore.CheckpointStatus;
import dev.kpssos.platform.planner.store.PlannerBackfillStore.RejectionReason;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.ProgramDayMirror;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.TaskMirror;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.Unmapped;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.UnmappedOutcome;
import dev.kpssos.platform.planner.store.PlannerOrigin;
import dev.kpssos.platform.planner.store.PlannerParityStore.ParityReport;
import dev.kpssos.platform.planner.store.PlannerParityStore.ParityVerdict;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore.AppliedFact;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore.CursorStatus;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore.Incident;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore.IncidentKind;
import dev.kpssos.platform.planner.store.PlannerWatermark;
import dev.kpssos.platform.planner.store.SealedDayStore.ChangeCause;
import dev.kpssos.platform.planner.store.SealedDayStore.PostSealChange;
import dev.kpssos.platform.planner.store.SealedDayStore.SealOrigin;
import dev.kpssos.platform.planner.store.SealedDayStore.SealedDayRecord;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W8-E — {@code PlannerStoresIT}: every Planner JDBC store on a real PostgreSQL 17 with the V001→V020 migrations, each
 * bound to the pool of the role that uses it (backfill role for the backfill's writes, runtime role for the shadow, the
 * post-seal log and the parity report). Never skips: no Docker → the shared container fails the class.
 */
class PlannerStoresIT {

  static final UUID USER = UUID.fromString("40000000-0000-4000-8000-000000000001");
  static final UUID PREP = UUID.fromString("40000000-0000-4000-8000-0000000000b1");
  static final UUID DAY = UUID.fromString("40000000-0000-4000-8000-0000000000d1");
  static final UUID TASK = UUID.fromString("40000000-0000-4000-8000-0000000000e1");
  static final String TS = "2026-07-15T06:00:00.000001Z";
  static final String SHA_A = "a".repeat(64);
  static final String SHA_B = "b".repeat(64);
  static final String SHA_C = "c".repeat(64);
  static final String CONSUMER = "planner-shadow";

  static Instant now() {
    return Instant.now().truncatedTo(ChronoUnit.MICROS);
  }

  static ProgramDayMirror day(String note, String rowSha, long position, PlannerOrigin origin) {
    TextDigest d = note == null ? null : PlannerRowDigest.textDigest(note);
    return new ProgramDayMirror(DAY, USER, PREP, "2026-07-15", LocalDate.parse("2026-07-15"), 1, "temel", false, false, false, note, d,
        null, null, null, null, TS, TS, rowSha, position, origin, origin == PlannerOrigin.MIGRATION_BASELINE ? now() : null);
  }

  static TaskMirror task(String status, String rowSha) {
    return new TaskMirror(TASK, USER, PREP, DAY, "matematik", null, PlannerRowDigest.textDigest("k".repeat(200)), null, "legacy_type",
        "Başlık", PlannerRowDigest.textDigest("Başlık"), (int) Short.MAX_VALUE, status, null, 2, Short.MIN_VALUE, null, TS, TS,
        "not\u0001\u2028", PlannerRowDigest.textDigest("not\u0001\u2028"), rowSha, 3, PlannerOrigin.MIGRATION_BASELINE, now());
  }

  // ================================================================================================ mirrors

  @Test
  void mirror_upserts_are_lossless_and_write_nothing_when_unchanged() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcClient owner = p.owner();
      JdbcPlannerMirrorStore mirrors = new JdbcPlannerMirrorStore(pool.dataSource());

      ProgramDayMirror d = day("Günün notu ✓", SHA_A, 3, PlannerOrigin.MIGRATION_BASELINE);
      assertThat(mirrors.upsertDay(d, now())).isTrue();
      String writtenAt = owner.sql("SELECT mirrored_at::text FROM planner.planner_program_day").query(String.class).single();
      assertThat(mirrors.upsertDay(day("Günün notu ✓", SHA_A, 3, PlannerOrigin.MIGRATION_BASELINE), now()))
          .as("an identical row (only the write times differ) writes nothing").isFalse();
      assertThat(owner.sql("SELECT mirrored_at::text FROM planner.planner_program_day").query(String.class).single()).isEqualTo(writtenAt);
      ProgramDayMirror read = mirrors.findDay(DAY).orElseThrow();
      assertThat(read.note()).isEqualTo("Günün notu ✓");
      assertThat(read.noteDigest()).isEqualTo(PlannerRowDigest.textDigest("Günün notu ✓"));
      assertThat(read.dayDate()).isEqualTo(LocalDate.parse("2026-07-15"));
      assertThat(read.rowSha256()).isEqualTo(SHA_A);
      assertThat(read.origin()).isEqualTo(PlannerOrigin.MIGRATION_BASELINE);

      // a tail-form row (raw NULL, digest kept) is a change, and so is a new digest or position
      TextDigest kept = PlannerRowDigest.textDigest("Günün notu ✓");
      ProgramDayMirror tail = new ProgramDayMirror(DAY, USER, PREP, "2026-07-15", LocalDate.parse("2026-07-15"), 1, "temel", false, false,
          false, null, kept, null, null, null, null, TS, TS, SHA_A, 4, PlannerOrigin.LIVE_TAIL, null);
      assertThat(mirrors.upsertDay(tail, now())).isTrue();
      assertThat(mirrors.findDay(DAY).orElseThrow().note()).isNull();
      assertThat(mirrors.findDay(DAY).orElseThrow().noteDigest()).isEqualTo(kept);
      assertThat(mirrors.findDay(DAY).orElseThrow().migratedAt()).isNull();

      // T22: UNREPRESENTABLE date (NULL typed date), any SMALLINT, open phase
      UUID other = UUID.fromString("40000000-0000-4000-8000-0000000000d2");
      assertThat(mirrors.upsertDay(new ProgramDayMirror(other, USER, PREP, "UNREPRESENTABLE", null, Short.MIN_VALUE, "", true, true, true,
          "", PlannerRowDigest.textDigest(""), null, null, "UNREPRESENTABLE", "UNREPRESENTABLE", "UNREPRESENTABLE", "UNREPRESENTABLE",
          SHA_B, 0, PlannerOrigin.MIGRATION_BASELINE, now()), now())).isTrue();
      ProgramDayMirror u = mirrors.findDay(other).orElseThrow();
      assertThat(u.dayDate()).isNull();
      assertThat(u.dayNumber()).isEqualTo(Short.MIN_VALUE);
      assertThat(u.note()).isEmpty();
      assertThat(mirrors.daysOf(USER)).extracting(ProgramDayMirror::legacyDayId).containsExactly(DAY, other);

      // task: oversize key as digest only, exact SMALLINT extremes, control characters in free text
      assertThat(mirrors.upsertTask(task("bekliyor", SHA_C), now())).isTrue();
      assertThat(mirrors.upsertTask(task("bekliyor", SHA_C), now())).isFalse();
      TaskMirror t = mirrors.findTask(TASK).orElseThrow();
      assertThat(t.topicKey()).isNull();
      assertThat(t.topicKeyOversize()).isEqualTo(PlannerRowDigest.textDigest("k".repeat(200)));
      assertThat(t.targetQuestions()).isEqualTo((int) Short.MAX_VALUE);
      assertThat(t.sortOrder()).isEqualTo(Short.MIN_VALUE);
      assertThat(t.cancelNote()).isEqualTo("not\u0001\u2028");
      assertThat(mirrors.upsertTask(task("tamamlandi", SHA_A), now())).isTrue();
      assertThat(mirrors.findTask(TASK).orElseThrow().status()).isEqualTo("tamamlandi");
      assertThat(mirrors.tasksOfDay(DAY)).hasSize(1);
      assertThat(mirrors.tasksOf(USER)).hasSize(1);

      // quarantine: digests only, ordered
      UUID t2 = UUID.fromString("40000000-0000-4000-8000-0000000000e2");
      mirrors.recordUnmapped(new Unmapped("r1", USER, t2, SHA_B, UnmappedOutcome.AMBIGUOUS), now());
      mirrors.recordUnmapped(new Unmapped("r1", USER, TASK, SHA_A, UnmappedOutcome.UNKNOWN_KEY), now());
      assertThat(mirrors.unmappedOf("r1")).extracting(Unmapped::legacyTaskId).containsExactly(TASK, t2);
      assertThat(mirrors.unmappedOf("r2")).isEmpty();
      assertThat(owner.sql("SELECT count(*) FROM planner.planner_program_day").query(Integer.class).single()).isEqualTo(2);
    }
  }

  @Test
  void a_mirror_write_at_an_older_source_position_is_refused_and_writes_nothing() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcClient owner = p.owner();
      JdbcPlannerMirrorStore mirrors = new JdbcPlannerMirrorStore(pool.dataSource());

      // the shadow applied a newer fact (position 9) to the day; a baseline state read at watermark 8 must not undo it
      TextDigest kept = PlannerRowDigest.textDigest("yeni not");
      ProgramDayMirror tail = new ProgramDayMirror(DAY, USER, PREP, "2026-07-15", LocalDate.parse("2026-07-15"), 1, "temel", false, false,
          false, null, kept, null, null, null, null, TS, TS, SHA_B, 9, PlannerOrigin.LIVE_TAIL, null);
      assertThat(mirrors.upsertDay(tail, now())).isTrue();
      String before = owner.sql("SELECT to_jsonb(d)::text FROM planner.planner_program_day d").query(String.class).single();
      assertThatThrownBy(() -> mirrors.upsertDay(day("eski not", SHA_A, 8, PlannerOrigin.MIGRATION_BASELINE), now()))
          .isInstanceOf(PlannerStoreException.class)
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo(PlannerStoreException.STALE_POSITION));
      assertThat(owner.sql("SELECT to_jsonb(d)::text FROM planner.planner_program_day d").query(String.class).single())
          .as("the newer row is untouched").isEqualTo(before);
      // the same older state that is otherwise identical is refused too (never silently treated as unchanged)
      assertThatThrownBy(() -> mirrors.upsertDay(new ProgramDayMirror(DAY, USER, PREP, "2026-07-15", LocalDate.parse("2026-07-15"), 1,
              "temel", false, false, false, null, kept, null, null, null, null, TS, TS, SHA_B, 8, PlannerOrigin.LIVE_TAIL, null), now()))
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo(PlannerStoreException.STALE_POSITION));
      // an equal position may rewrite (a re-baseline at the same watermark), a higher one moves it forward
      assertThat(mirrors.upsertDay(day("yeni not", SHA_B, 9, PlannerOrigin.MIGRATION_BASELINE), now())).isTrue();
      assertThat(mirrors.findDay(DAY).orElseThrow().origin()).isEqualTo(PlannerOrigin.MIGRATION_BASELINE);
      assertThat(mirrors.upsertDay(day("yeni not", SHA_B, 9, PlannerOrigin.MIGRATION_BASELINE), now())).isFalse();
      assertThat(mirrors.upsertDay(day("daha yeni", SHA_C, 10, PlannerOrigin.MIGRATION_BASELINE), now())).isTrue();
      assertThat(mirrors.findDay(DAY).orElseThrow().sourcePosition()).isEqualTo(10);

      // task (stored at position 3 by task(...)): an older state is refused, the stored row kept
      assertThat(mirrors.upsertTask(task("bekliyor", SHA_C), now())).isTrue();
      TaskMirror t = task("tamamlandi", SHA_A);
      TaskMirror older = new TaskMirror(t.legacyTaskId(), t.userId(), t.preparationId(), t.legacyDayId(), t.subjectKey(), t.topicKey(),
          t.topicKeyOversize(), t.curriculumTopicId(), t.type(), t.title(), t.titleDigest(), t.targetQuestions(), t.status(),
          t.carriedFromTaskId(), t.carryCount(), t.sortOrder(), t.completedAt(), t.createdAt(), t.updatedAt(), t.cancelNote(),
          t.cancelNoteDigest(), t.rowSha256(), 2, t.origin(), t.migratedAt());
      assertThatThrownBy(() -> mirrors.upsertTask(older, now()))
          .isInstanceOf(PlannerStoreException.class)
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo(PlannerStoreException.STALE_POSITION));
      assertThat(mirrors.findTask(TASK).orElseThrow().status()).isEqualTo("bekliyor");
      assertThat(mirrors.findTask(TASK).orElseThrow().sourcePosition()).isEqualTo(3);
    }
  }

  @Test
  void the_backfill_role_cannot_delete_a_mirror_row() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      new JdbcPlannerMirrorStore(pool.dataSource()).upsertDay(day(null, SHA_A, 0, PlannerOrigin.MIGRATION_BASELINE), now());
      JdbcClient backfill = JdbcClient.create(pool.dataSource());
      assertThatThrownBy(() -> backfill.sql("DELETE FROM planner.planner_program_day").update())
          .satisfies(e -> assertThat(PlannerProvisioning.sqlState(e)).isEqualTo("42501"));
    }
  }

  // ================================================================================================ sealed history

  @Test
  void a_sealed_record_is_written_once_and_post_seal_changes_append_idempotently() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource backfillPool = p.newBackfillDataSource();
        ContextBoundDataSource runtimePool = p.newRuntimeDataSource()) {
      JdbcClient owner = p.owner();
      JdbcSealedDayStore backfill = new JdbcSealedDayStore(backfillPool.dataSource());
      JdbcSealedDayStore runtime = new JdbcSealedDayStore(runtimePool.dataSource());
      Instant at = now();
      SealedDayRecord first = new SealedDayRecord(UUID.randomUUID(), DAY, USER, PREP, "2026-07-15", "2026-07-16T00:05:00.000000Z",
          SealOrigin.MIGRATION_BASELINE, SHA_A, SHA_B, 3, 42, at, at);
      assertThat(backfill.recordIfAbsent(first)).isTrue();
      SealedDayRecord second = new SealedDayRecord(UUID.randomUUID(), DAY, USER, PREP, "2026-07-15", "2026-07-17T00:05:00.000000Z",
          SealOrigin.LIVE_TAIL, SHA_C, SHA_C, 9, 50, null, at);
      assertThat(runtime.recordIfAbsent(second)).as("the first record wins").isFalse();
      assertThat(runtime.find(DAY).orElseThrow()).isEqualTo(first);
      assertThat(runtime.sealedOf(USER)).containsExactly(first);
      assertThatThrownBy(() -> owner.sql("UPDATE planner.planner_sealed_day SET task_count = 0").update())
          .satisfies(e -> assertThat(PlannerProvisioning.sqlState(e)).isEqualTo("PS000"));

      PostSealChange change = new PostSealChange(UUID.randomUUID(), DAY, TASK, 43, ChangeCause.TASK_STATUS_SET, SHA_A, SHA_B,
          PlannerOrigin.LIVE_TAIL, null, at);
      assertThat(runtime.appendPostSealChange(change)).isTrue();
      assertThat(runtime.appendPostSealChange(new PostSealChange(UUID.randomUUID(), DAY, TASK, 43, ChangeCause.TASK_STATUS_SET, SHA_A,
          SHA_B, PlannerOrigin.LIVE_TAIL, null, at))).as("a replay of the same fact writes nothing").isFalse();
      assertThatThrownBy(() -> runtime.appendPostSealChange(new PostSealChange(UUID.randomUUID(), DAY, TASK, 43, ChangeCause.RECONCILED,
          SHA_A, SHA_C, PlannerOrigin.LIVE_TAIL, null, at)))
          .isInstanceOf(PlannerStoreException.class)
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo(PlannerStoreException.CONFLICT));
      runtime.appendPostSealChange(new PostSealChange(UUID.randomUUID(), DAY, null, 44, ChangeCause.REST_DAY, null, SHA_C,
          PlannerOrigin.LIVE_TAIL, null, at));
      assertThat(runtime.postSealChangesOf(DAY)).extracting(PostSealChange::sourcePosition).containsExactly(43L, 44L);
      assertThat(runtime.postSealChangesOf(DAY).get(0).cause()).isEqualTo(ChangeCause.TASK_STATUS_SET);
      assertThat(runtime.postSealChangesOf(DAY).get(1).legacyTaskId()).isNull();

      // the backfill role never appends a LIVE_TAIL (fact) row: the V020 writer rule
      assertThatThrownBy(() -> backfill.appendPostSealChange(new PostSealChange(UUID.randomUUID(), DAY, null, 45, ChangeCause.SEALED,
          null, SHA_A, PlannerOrigin.LIVE_TAIL, null, at)))
          .satisfies(e -> assertThat(PlannerProvisioning.sqlState(e)).isEqualTo("42501"));

      // D-W8-A-15: one re-baseline logs every changed row of the sealed day at the same watermark (here 44, which the
      // shadow also used for a fact row: the two origins have independent keys)
      UUID otherTask = UUID.fromString("40000000-0000-4000-8000-0000000000e2");
      assertThat(backfill.appendPostSealChange(new PostSealChange(UUID.randomUUID(), DAY, null, 44, ChangeCause.REBASELINED, SHA_A, SHA_B,
          PlannerOrigin.MIGRATION_BASELINE, at, at))).as("the re-baselined day row").isTrue();
      assertThat(backfill.appendPostSealChange(new PostSealChange(UUID.randomUUID(), DAY, TASK, 44, ChangeCause.REBASELINED, SHA_A, SHA_C,
          PlannerOrigin.MIGRATION_BASELINE, at, at))).as("a re-baselined task at the same watermark").isTrue();
      assertThat(backfill.appendPostSealChange(new PostSealChange(UUID.randomUUID(), DAY, otherTask, 44, ChangeCause.REBASELINED, null,
          SHA_C, PlannerOrigin.MIGRATION_BASELINE, at, at))).as("a task new after the seal, same watermark").isTrue();
      assertThat(backfill.appendPostSealChange(new PostSealChange(UUID.randomUUID(), DAY, TASK, 44, ChangeCause.REBASELINED, SHA_A, SHA_C,
          PlannerOrigin.MIGRATION_BASELINE, at, at))).as("a re-run of the same re-baseline writes nothing").isFalse();
      assertThat(backfill.appendPostSealChange(new PostSealChange(UUID.randomUUID(), DAY, null, 44, ChangeCause.REBASELINED, SHA_A, SHA_B,
          PlannerOrigin.MIGRATION_BASELINE, at, at))).as("a re-run of the same day row writes nothing").isFalse();
      assertThatThrownBy(() -> backfill.appendPostSealChange(new PostSealChange(UUID.randomUUID(), DAY, TASK, 44, ChangeCause.REBASELINED,
          SHA_B, SHA_C, PlannerOrigin.MIGRATION_BASELINE, at, at)))
          .as("a different change at the same (day, task, watermark) fails closed")
          .isInstanceOf(PlannerStoreException.class)
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo(PlannerStoreException.CONFLICT));
      assertThatThrownBy(() -> runtime.appendPostSealChange(new PostSealChange(UUID.randomUUID(), DAY, otherTask, 46,
          ChangeCause.REBASELINED, null, SHA_C, PlannerOrigin.MIGRATION_BASELINE, at, at)))
          .as("the runtime role never appends a MIGRATION_BASELINE row")
          .satisfies(e -> assertThat(PlannerProvisioning.sqlState(e)).isEqualTo("42501"));
      assertThat(runtime.postSealChangesOf(DAY))
          .extracting(c -> c.sourcePosition() + "/" + c.origin() + "/" + c.legacyTaskId())
          .containsExactly("43/LIVE_TAIL/" + TASK, "44/LIVE_TAIL/null", "44/MIGRATION_BASELINE/null", "44/MIGRATION_BASELINE/" + TASK,
              "44/MIGRATION_BASELINE/" + otherTask);
    }
  }

  // ================================================================================================ checkpoints

  @Test
  void checkpoints_never_reopen_a_finished_learner_and_the_latest_completed_follows_the_v020_rule() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcPlannerBackfillStore store = new JdbcPlannerBackfillStore(pool.dataSource());
      UUID other = UUID.fromString("40000000-0000-4000-8000-000000000002");
      store.startOrResumeRun("r1", now());
      assertThat(store.startOrResumeRun("r1", now()).importedCount()).isZero();
      store.beginLearner("r1", USER, new PlannerWatermark(1, 5), now());
      assertThat(store.beginLearner("r1", USER, new PlannerWatermark(2, 6), now()).watermark().plannerFactStream())
          .as("an in-progress checkpoint resumes at the newer watermark").isEqualTo(6);
      store.completeLearner("r1", USER, now());
      assertThat(store.beginLearner("r1", USER, new PlannerWatermark(9, 9), now()).status()).isEqualTo(CheckpointStatus.COMPLETED);
      assertThat(store.rejectLearner("r1", USER, RejectionReason.INELIGIBLE, new PlannerWatermark(9, 9), now()).status())
          .as("a completed checkpoint is never rewritten").isEqualTo(CheckpointStatus.COMPLETED);
      assertThatThrownBy(() -> store.completeLearner("r1", USER, now())).isInstanceOf(IllegalStateException.class);
      store.rejectLearner("r1", other, RejectionReason.NO_BASELINE, new PlannerWatermark(0, 0), now());
      assertThat(store.checkpointsOf("r1")).extracting(c -> c.userId()).containsExactly(USER, other);
      assertThat(store.counts("r1")).containsExactly(1, 1);
      store.completeRun("r1", 1, 1, now());

      store.startOrResumeRun("r2", now());
      store.beginLearner("r2", USER, new PlannerWatermark(3, 4), now());
      store.completeLearner("r2", USER, now());
      assertThat(store.latestCompleted(USER).orElseThrow().runKey()).as("the highest plannerFactStream wins").isEqualTo("r1");
      assertThat(store.latestCompleted(other)).as("a rejected checkpoint is never a base").isEmpty();
    }
  }

  @Test
  void a_learner_in_progress_under_another_run_key_is_refused_until_that_run_key_resumes() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource backfillPool = p.newBackfillDataSource();
        ContextBoundDataSource runtimePool = p.newRuntimeDataSource()) {
      JdbcPlannerBackfillStore store = new JdbcPlannerBackfillStore(backfillPool.dataSource());
      JdbcPlannerShadowCursorStore cursors = new JdbcPlannerShadowCursorStore(runtimePool.dataSource());
      UUID other = UUID.fromString("40000000-0000-4000-8000-000000000002");

      // run "ra" fails mid-learner and is abandoned: its checkpoint stays in_progress
      store.startOrResumeRun("ra", now());
      store.beginLearner("ra", USER, new PlannerWatermark(1, 5), now());

      // a new run key may not settle the learner beside it (that would leave "ra" in_progress for good, V020 PS001)
      store.startOrResumeRun("rb", now());
      assertThatThrownBy(() -> store.beginLearner("rb", USER, new PlannerWatermark(2, 6), now()))
          .isInstanceOf(PlannerStoreException.class)
          .hasMessageContaining("in run ra")
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo(PlannerStoreException.CONFLICT));
      assertThatThrownBy(() -> store.rejectLearner("rb", USER, RejectionReason.INELIGIBLE, new PlannerWatermark(2, 6), now()))
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo(PlannerStoreException.CONFLICT));
      assertThat(store.checkpoint("rb", USER)).isEmpty();
      assertThat(store.beginLearner("rb", other, new PlannerWatermark(0, 1), now()).status())
          .as("another learner is not affected").isEqualTo(CheckpointStatus.IN_PROGRESS);
      store.completeLearner("rb", other, now());

      // resuming "ra" settles the learner; then "rb" may settle it too and the shadow can open
      store.beginLearner("ra", USER, new PlannerWatermark(2, 6), now());
      store.completeLearner("ra", USER, now());
      store.beginLearner("rb", USER, new PlannerWatermark(2, 6), now());
      store.completeLearner("rb", USER, now());
      assertThat(cursors.open(CONSUMER, USER).baseWatermark()).isEqualTo(6);
    }
  }

  // ================================================================================================ shadow cursor + parity

  @Test
  void the_shadow_cursor_and_parity_stores_go_through_the_security_definer_functions() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource backfillPool = p.newBackfillDataSource();
        ContextBoundDataSource runtimePool = p.newRuntimeDataSource()) {
      JdbcPlannerShadowCursorStore cursors = new JdbcPlannerShadowCursorStore(runtimePool.dataSource());
      JdbcPlannerParityStore parity = new JdbcPlannerParityStore(runtimePool.dataSource());
      JdbcPlannerBackfillStore checkpoints = new JdbcPlannerBackfillStore(backfillPool.dataSource());

      assertThatThrownBy(() -> cursors.open(CONSUMER, USER))
          .isInstanceOf(PlannerStoreException.class)
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo("PS001"));
      checkpoints.startOrResumeRun("r1", now());
      checkpoints.beginLearner("r1", USER, new PlannerWatermark(2, 10), now());
      assertThatThrownBy(() -> cursors.open(CONSUMER, USER)).as("in progress").satisfies(
          e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo("PS001"));
      checkpoints.completeLearner("r1", USER, now());

      var opened = cursors.open(CONSUMER, USER);
      assertThat(opened.baseRunKey()).isEqualTo("r1");
      assertThat(opened.baseWatermark()).isEqualTo(10);
      assertThat(opened.appliedSequence()).isEqualTo(10);
      assertThat(opened.status()).isEqualTo(CursorStatus.OPEN);
      assertThat(cursors.claim(CONSUMER, USER).appliedSequence()).isEqualTo(10);

      UUID e11 = UUID.randomUUID();
      assertThat(cursors.recordApplied(CONSUMER, USER, new AppliedFact(11, e11, "planner.task.state.changed", SHA_A, now()))).isEqualTo(11);
      assertThatThrownBy(() -> cursors.recordApplied(CONSUMER, USER,
              new AppliedFact(13, UUID.randomUUID(), "planner.task.state.changed", SHA_A, now())))
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo("PS005"));
      assertThat(cursors.recordHold(CONSUMER, USER)).isEqualTo(1);
      assertThat(cursors.find(CONSUMER, USER).orElseThrow().status()).isEqualTo(CursorStatus.HOLDING);
      cursors.recordApplied(CONSUMER, USER, new AppliedFact(12, UUID.randomUUID(), "planner.program-day.state.changed", SHA_B, now()));
      assertThat(cursors.find(CONSUMER, USER).orElseThrow().status()).isEqualTo(CursorStatus.OPEN);
      assertThat(parity.receiptCount(CONSUMER, USER)).isEqualTo(2);

      UUID incident = cursors.recordIncident(CONSUMER, USER,
          new Incident(IncidentKind.SEQUENCE_GAP, 14L, null, "planner.task.state.changed", "gap at 13", List.of("13", "a\"b,{c}"), null));
      var halted = cursors.find(CONSUMER, USER).orElseThrow();
      assertThat(halted.status()).isEqualTo(CursorStatus.HALTED);
      assertThat(halted.haltedIncidentId()).isEqualTo(incident);
      assertThatThrownBy(() -> cursors.recordApplied(CONSUMER, USER,
              new AppliedFact(13, UUID.randomUUID(), "planner.task.state.changed", SHA_A, now())))
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo("PS004"));
      var incidents = parity.incidentsOf(CONSUMER);
      assertThat(incidents).hasSize(1);
      assertThat(incidents.get(0).kind()).isEqualTo(IncidentKind.SEQUENCE_GAP);
      assertThat(incidents.get(0).refs()).containsExactly("13", "a\"b,{c}");
      assertThat(incidents.get(0).streamPosition()).isEqualTo(14L);

      UUID r1 = parity.recordParityReport(new ParityReport(ParityVerdict.NO_COMPARABLE_LEARNERS, 0, 2, 0, "{\"learners\":[]}", null));
      UUID r2 = parity.recordParityReport(new ParityReport(ParityVerdict.CLEAN, 1, 0, 0, "{}", SHA_C));
      assertThat(parity.reports()).extracting(r -> r.id()).containsExactlyInAnyOrder(r1, r2);
      assertThat(parity.reports().stream().filter(r -> r.id().equals(r2)).findFirst().orElseThrow().report().artifactSha256())
          .isEqualTo(SHA_C);

      // the backfill role reaches no function
      assertThatThrownBy(() -> new JdbcPlannerShadowCursorStore(backfillPool.dataSource()).open(CONSUMER, USER))
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo("42501"));
    }
  }
}
