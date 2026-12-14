package dev.kpssos.platform.planner.backfill;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.planner.PlannerProvisioning;
import dev.kpssos.platform.planner.backfill.W8eFakePorts.FakeBaseline;
import dev.kpssos.platform.planner.backfill.W8eFakePorts.FakeEligibility;
import dev.kpssos.platform.planner.backfill.W8eFakePorts.FakePreparations;
import dev.kpssos.platform.planner.backfill.W8eFakePorts.FakeTopics;
import dev.kpssos.platform.planner.persistence.JdbcPlannerShadowCursorStore;
import dev.kpssos.platform.planner.persistence.PlannerStoreException;
import dev.kpssos.platform.planner.persistence.PlannerStores;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerEligibility;
import dev.kpssos.platform.planner.port.PlannerPreparationScope;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import dev.kpssos.platform.planner.store.PlannerBackfillStore.CheckpointStatus;
import dev.kpssos.platform.planner.store.PlannerBackfillStore.RejectionReason;
import dev.kpssos.platform.planner.store.PlannerBackfillStore.RunStatus;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.TaskMirror;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.Unmapped;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.UnmappedOutcome;
import dev.kpssos.platform.planner.store.PlannerOrigin;
import dev.kpssos.platform.planner.store.SealedDayStore.ChangeCause;
import dev.kpssos.platform.planner.store.SealedDayStore.PostSealChange;
import dev.kpssos.platform.planner.store.SealedDayStore.SealOrigin;
import dev.kpssos.platform.planner.store.SealedDayStore.SealedDayRecord;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W8-E — {@code PlannerBackfillIT} (WAVE8_EXECUTION_BRIEF §4 W8-E): the baseline backfill on a real PostgreSQL 17 with
 * the V001→V020 migrations, the BACKFILL role's pool and fake ports. Never skips: no Docker → the shared container fails
 * the class.
 */
class PlannerBackfillIT {

  static final UUID U_MAIN = UUID.fromString("10000000-0000-4000-8000-000000000001");
  static final UUID U_SECOND = UUID.fromString("10000000-0000-4000-8000-000000000002");
  static final UUID U_INELIGIBLE = UUID.fromString("10000000-0000-4000-8000-000000000003");
  static final UUID U_NOT_ESTABLISHED = UUID.fromString("10000000-0000-4000-8000-000000000004");
  static final UUID U_NO_BASELINE = UUID.fromString("10000000-0000-4000-8000-000000000005");
  static final UUID U_VIOLATION = UUID.fromString("10000000-0000-4000-8000-000000000006");
  static final List<UUID> REJECTED = List.of(U_INELIGIBLE, U_NOT_ESTABLISHED, U_NO_BASELINE, U_VIOLATION);
  static final String RUN = "w8e-run-1";
  static final String OVERSIZE_KEY = "uzun-anahtar-" + "ç".repeat(130);
  static final String CLOSED_D1 = "2026-07-16T00:05:00.000000Z";
  static final String CLOSED_D2 = "2026-07-17T00:05:00.000000Z";

  /** The main learner: three sealed days (one with tasks, one empty, one with T22-unrepresentable values), one open day. */
  static W8eBaselines.Builder main() {
    W8eBaselines.Builder b = W8eBaselines.learner(U_MAIN).positions(7, 42);
    b.day(W8eBaselines.day(U_MAIN, b.dayId("d1"), "2026-07-15", 1, "temel", false, "Günün notu — ğüşöçı \"alıntı\"\n", "düzeltme",
        "2026-07-15T18:10:00.500000Z", CLOSED_D1, W8eBaselines.TS, CLOSED_D1));
    b.day(W8eBaselines.day(U_MAIN, b.dayId("d2"), "2026-07-16", 2, "temel", true, null, null, null, CLOSED_D2, W8eBaselines.TS,
        CLOSED_D2));
    b.day("d3", "2026-07-17", 3, null);
    b.day(W8eBaselines.day(U_MAIN, b.dayId("dU"), "UNREPRESENTABLE", 83, "legacy", false, "", null, "UNREPRESENTABLE",
        "UNREPRESENTABLE", "UNREPRESENTABLE", "UNREPRESENTABLE"));
    b.task("t1", "d1", "matematik", "mat-sayilar", 0);
    b.task(W8eBaselines.task(U_MAIN, b.taskId("t2"), b.dayId("d1"), "turkce", "unknown-eski-konu", "soru_cozumu", "Soru çöz", 40,
        "iptal", null, 0, 1, null, "iptal notu ✓"));
    b.task(W8eBaselines.task(U_MAIN, b.taskId("t3"), b.dayId("d1"), "tarih", OVERSIZE_KEY, "legacy_type", "Uzun", null,
        "tamamlandi", null, 0, 2, "2026-07-15T12:00:00.000000Z", null));
    b.task(W8eBaselines.task(U_MAIN, b.taskId("t4"), b.dayId("d3"), null, null, "tekrar", "Konusuz", null, "bekliyor", null, 0, 0,
        null, null));
    b.task("t5", "d3", "cografya", "foreign-iklim", 1);
    b.task(W8eBaselines.task(U_MAIN, b.taskId("t6"), b.dayId("d3"), "turkce", "unknown-eski-konu", "soru_cozumu", "Soru çöz", 15,
        "bekliyor", b.taskId("t2"), 1, 2, null, null));
    return b;
  }

  static FakeBaseline baseline() {
    FakeBaseline f = new FakeBaseline();
    f.put(main().build());
    W8eBaselines.Builder second = W8eBaselines.learner(U_SECOND).positions(0, 0);
    second.day("s1", "2026-07-15", 1, null).task("s1t1", "s1", "vatandaslik", "ambiguous-anayasa", 0);
    f.put(second.build());
    for (UUID u : REJECTED) {
      f.put(W8eBaselines.learner(u).positions(3, 9).day("r1", "2026-07-15", 1, CLOSED_D1).task("r1t1", "r1", "matematik", "mat", 0)
          .build());
    }
    return f;
  }

  static FakeEligibility eligibility() {
    FakeEligibility e = new FakeEligibility();
    e.answers.put(U_INELIGIBLE, PlannerEligibility.INELIGIBLE);
    e.answers.put(U_NOT_ESTABLISHED, PlannerEligibility.NOT_ESTABLISHED);
    return e;
  }

  static FakePreparations preparations() {
    FakePreparations p = new FakePreparations();
    p.answers.put(U_NO_BASELINE, new PlannerPreparationScope.NoBaseline());
    p.answers.put(U_VIOLATION, new PlannerPreparationScope.IntegrityViolation("PINS_DISAGREE"));
    return p;
  }

  static PlannerBackfill backfill(FakeBaseline b, FakeTopics topics, PlannerStores stores, int pageSize) {
    return PlannerBackfill.over(b, eligibility(), preparations(), topics, stores, Clock.systemUTC(), pageSize);
  }

  // ================================================================================================ full run

  @Test
  void a_backfill_imports_attributes_quarantines_rejects_and_records_every_sealed_day() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcClient owner = p.owner();
      PlannerStores stores = PlannerStores.over(pool.dataSource());
      FakeBaseline baseline = baseline();
      FakeTopics topics = new FakeTopics();

      PlannerBackfillSummary s = backfill(baseline, topics, stores, 2).run(RUN);

      // counts: two imported, one rejection per reason, each counted
      assertThat(s.alreadyCompleted()).isFalse();
      assertThat(s.imported()).isEqualTo(2);
      for (RejectionReason r : RejectionReason.values()) {
        assertThat(s.rejected(r)).as(r.name()).isEqualTo(1);
      }
      assertThat(s.mirrorRowsWritten()).isEqualTo(4 + 6 + 1 + 1);
      assertThat(s.sealedRecordsWritten()).isEqualTo(3);
      assertThat(s.unmapped()).as("t2, t3 (oversize), t5, t6 and the second learner's task").isEqualTo(5);
      assertThat(baseline.pages.get()).as("keyset pages of 2 over 6 learners").isEqualTo(3);
      assertThat(baseline.limits).containsOnly(2);
      assertThat(topics.calls.get()).as("the oversize key is never sent to the port; one call per distinct key").isEqualTo(4);

      var run = stores.backfill().run(RUN).orElseThrow();
      assertThat(run.status()).isEqualTo(RunStatus.COMPLETED);
      assertThat(run.importedCount()).isEqualTo(2);
      assertThat(run.rejectedCount()).isEqualTo(4);

      // rejected learners: the right reason, their watermark, zero rows anywhere
      Map<UUID, RejectionReason> reasons = Map.of(U_INELIGIBLE, RejectionReason.INELIGIBLE, U_NOT_ESTABLISHED,
          RejectionReason.ELIGIBILITY_NOT_ESTABLISHED, U_NO_BASELINE, RejectionReason.NO_BASELINE, U_VIOLATION,
          RejectionReason.INTEGRITY_VIOLATION);
      for (var e : reasons.entrySet()) {
        var cp = stores.backfill().checkpoint(RUN, e.getKey()).orElseThrow();
        assertThat(cp.status()).isEqualTo(CheckpointStatus.REJECTED);
        assertThat(cp.rejectionReason()).isEqualTo(e.getValue());
        assertThat(cp.watermark().plannerFactStream()).isEqualTo(9);
        assertThat(userRows(owner, e.getKey())).as("a rejected learner has no mirror, sealed or quarantine row").isZero();
      }

      // the main learner: completed at its watermark, every row mirrored losslessly and attributed
      var cp = stores.backfill().checkpoint(RUN, U_MAIN).orElseThrow();
      assertThat(cp.status()).isEqualTo(CheckpointStatus.COMPLETED);
      assertThat(cp.watermark().plannerStream()).isEqualTo(7);
      assertThat(cp.watermark().plannerFactStream()).isEqualTo(42);
      LearnerPlannerBaseline legacy = baseline.learners.get(U_MAIN.toString());
      assertThat(stores.mirrors().daysOf(U_MAIN)).hasSize(4);
      assertThat(stores.mirrors().tasksOf(U_MAIN)).hasSize(6);
      for (PlannerDayRow d : legacy.days()) {
        var m = stores.mirrors().findDay(d.programDayId()).orElseThrow();
        assertThat(m.rowSha256()).isEqualTo(d.rowSha256());
        assertThat(m.preparationId()).isEqualTo(W8eFakePorts.preparationOf(U_MAIN));
        assertThat(m.origin()).isEqualTo(PlannerOrigin.MIGRATION_BASELINE);
        assertThat(m.migratedAt()).isNotNull();
        assertThat(m.sourcePosition()).isEqualTo(42);
        assertThat(m.dayDateToken()).isEqualTo(d.dayDate());
        assertThat(m.dayNumber()).isEqualTo(d.dayNumber());
        assertThat(m.phase()).isEqualTo(d.phase());
        assertThat(m.note()).isEqualTo(d.note());
        assertThat(m.noteDigest()).isEqualTo(d.noteDigest());
        assertThat(m.editNote()).isEqualTo(d.editNote());
        assertThat(m.editedAt()).isEqualTo(d.editedAt());
        assertThat(m.closedAt()).isEqualTo(d.closedAt());
        assertThat(m.createdAt()).isEqualTo(d.createdAt());
        assertThat(m.isRestDay()).isEqualTo(d.isRestDay());
      }
      var dU = stores.mirrors().findDay(W8eBaselines.id(U_MAIN + ":dU")).orElseThrow();
      assertThat(dU.dayDate()).as("UNREPRESENTABLE keeps a NULL typed date").isNull();
      assertThat(dU.dayNumber()).as("no 1..82 bound").isEqualTo(83);
      assertThat(stores.mirrors().findDay(W8eBaselines.id(U_MAIN + ":d1")).orElseThrow().dayDate()).hasToString("2026-07-15");
      for (PlannerTaskRow t : legacy.tasks()) {
        TaskMirror m = stores.mirrors().findTask(t.taskId()).orElseThrow();
        assertThat(m.rowSha256()).isEqualTo(t.rowSha256());
        assertThat(m.legacyDayId()).isEqualTo(t.programDayId());
        assertThat(m.title()).isEqualTo(t.title());
        assertThat(m.titleDigest()).isEqualTo(t.titleDigest());
        assertThat(m.cancelNote()).isEqualTo(t.cancelNote());
        assertThat(m.cancelNoteDigest()).isEqualTo(t.cancelNoteDigest());
        assertThat(m.topicKey()).isEqualTo(t.topicKey());
        assertThat(m.topicKeyOversize()).isEqualTo(t.topicKeyOversize());
        assertThat(m.type()).isEqualTo(t.type());
        assertThat(m.status()).isEqualTo(t.status());
        assertThat(m.targetQuestions()).isEqualTo(t.targetQuestions());
        assertThat(m.carriedFromTaskId()).isEqualTo(t.carriedFromTaskId());
        assertThat(m.carryCount()).isEqualTo(t.carryCount());
        assertThat(m.sortOrder()).isEqualTo(t.sortOrder());
        assertThat(m.completedAt()).isEqualTo(t.completedAt());
        assertThat(m.origin()).isEqualTo(PlannerOrigin.MIGRATION_BASELINE);
        assertThat(m.sourcePosition()).isEqualTo(42);
        assertThat(m.preparationId()).isEqualTo(W8eFakePorts.preparationOf(U_MAIN));
      }

      // T9: a resolved key gets its curriculum topic id; an unresolved one NULL + a quarantine row (the mirror row stays)
      assertThat(task(stores, U_MAIN, "t1").curriculumTopicId()).isEqualTo(W8eFakePorts.topicId("matematik", "mat-sayilar"));
      for (String name : List.of("t2", "t3", "t4", "t5", "t6")) {
        assertThat(task(stores, U_MAIN, name).curriculumTopicId()).as(name).isNull();
      }
      List<Unmapped> unmapped = stores.mirrors().unmappedOf(RUN);
      assertThat(unmapped).extracting(u -> u.legacyTaskId() + "/" + u.outcome())
          .containsExactlyInAnyOrder(
              W8eBaselines.id(U_MAIN + ":t2") + "/" + UnmappedOutcome.UNKNOWN_KEY,
              W8eBaselines.id(U_MAIN + ":t3") + "/" + UnmappedOutcome.UNKNOWN_KEY,
              W8eBaselines.id(U_MAIN + ":t5") + "/" + UnmappedOutcome.NOT_IN_VERSION,
              W8eBaselines.id(U_MAIN + ":t6") + "/" + UnmappedOutcome.UNKNOWN_KEY,
              W8eBaselines.id(U_SECOND + ":s1t1") + "/" + UnmappedOutcome.AMBIGUOUS);
      Unmapped oversize = unmapped.stream().filter(u -> u.legacyTaskId().equals(W8eBaselines.id(U_MAIN + ":t3"))).findFirst().orElseThrow();
      assertThat(oversize.topicKeySha256()).isEqualTo(sha256Hex(OVERSIZE_KEY.getBytes(StandardCharsets.UTF_8)));
      Unmapped t2 = unmapped.stream().filter(u -> u.legacyTaskId().equals(W8eBaselines.id(U_MAIN + ":t2"))).findFirst().orElseThrow();
      assertThat(t2.topicKeySha256()).as("the raw key never lands in the quarantine, only its digest")
          .isEqualTo(sha256Hex("unknown-eski-konu".getBytes(StandardCharsets.UTF_8)));
      assertThat(owner.sql("SELECT count(*) FROM planner.planner_task WHERE topic_key IS NULL AND topic_key_oversize_sha256 IS NOT NULL")
          .query(Integer.class).single()).isEqualTo(1);

      // T7: one record per sealed legacy day, at the baseline seal point, with an independently recomputed task_set_sha256
      List<SealedDayRecord> sealed = stores.sealedDays().sealedOf(U_MAIN);
      assertThat(sealed).hasSize(3);
      SealedDayRecord d1 = stores.sealedDays().find(W8eBaselines.id(U_MAIN + ":d1")).orElseThrow();
      List<String> d1Tasks = new ArrayList<>();
      legacy.tasks().stream().filter(t -> t.programDayId().equals(W8eBaselines.id(U_MAIN + ":d1"))).forEach(t -> d1Tasks.add(t.rowSha256()));
      assertThat(d1.taskCount()).isEqualTo(3);
      assertThat(d1.taskSetSha256()).isEqualTo(independentTaskSetSha256(d1Tasks));
      assertThat(d1.closedAtToken()).isEqualTo(CLOSED_D1);
      assertThat(d1.sealOrigin()).isEqualTo(SealOrigin.MIGRATION_BASELINE);
      assertThat(d1.origin()).isEqualTo(PlannerOrigin.MIGRATION_BASELINE);
      assertThat(d1.migratedAt()).isNotNull();
      assertThat(d1.sourcePosition()).isEqualTo(42);
      assertThat(d1.preparationId()).isEqualTo(W8eFakePorts.preparationOf(U_MAIN));
      assertThat(d1.dayRowSha256()).isEqualTo(legacy.days().get(0).rowSha256());
      SealedDayRecord d2 = stores.sealedDays().find(W8eBaselines.id(U_MAIN + ":d2")).orElseThrow();
      assertThat(d2.taskCount()).isZero();
      assertThat(d2.taskSetSha256()).isEqualTo(independentTaskSetSha256(List.of()));
      SealedDayRecord dUr = stores.sealedDays().find(W8eBaselines.id(U_MAIN + ":dU")).orElseThrow();
      assertThat(dUr.dayDateToken()).isEqualTo("UNREPRESENTABLE");
      assertThat(dUr.closedAtToken()).isEqualTo("UNREPRESENTABLE");
      assertThat(stores.sealedDays().find(W8eBaselines.id(U_MAIN + ":d3"))).as("no record for an unsealed day").isEmpty();
      assertThat(stores.sealedDays().sealedOf(U_SECOND)).isEmpty();

      // never: post-seal log, shadow state
      assertThat(count(owner, "planner_post_seal_change")).isZero();
      assertThat(count(owner, "planner_apply_cursor")).isZero();
    }
  }

  // ================================================================================================ idempotence

  @Test
  void a_re_run_writes_nothing() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcClient owner = p.owner();
      PlannerStores stores = PlannerStores.over(pool.dataSource());
      FakeBaseline baseline = baseline();
      backfill(baseline, new FakeTopics(), stores, 3).run(RUN);
      String before = fingerprint(owner);

      // the same (completed) run key: nothing read, nothing written
      int pages = baseline.pages.get();
      PlannerBackfillSummary same = backfill(baseline, new FakeTopics(), stores, 3).run(RUN);
      assertThat(same.alreadyCompleted()).isTrue();
      assertThat(same.imported()).isZero();
      assertThat(baseline.pages.get()).isEqualTo(pages);
      assertThat(fingerprint(owner)).isEqualTo(before);
      assertThat(count(owner, "planner_unmapped")).isEqualTo(5);

      // a NEW run key over the same legacy state: zero mirror / sealed rows written, their write times kept
      PlannerBackfillSummary again = backfill(baseline, new FakeTopics(), stores, 3).run("w8e-run-2");
      assertThat(again.imported()).isEqualTo(2);
      assertThat(again.mirrorRowsWritten()).isZero();
      assertThat(again.sealedRecordsWritten()).isZero();
      assertThat(fingerprint(owner)).as("mirrors and sealed records are byte-identical, write times included").isEqualTo(before);
      assertThat(stores.backfill().run("w8e-run-2").orElseThrow().status()).isEqualTo(RunStatus.COMPLETED);
      assertThat(stores.mirrors().unmappedOf("w8e-run-2")).as("the quarantine is counted per run").hasSize(5);
    }
  }

  @Test
  void a_changed_legacy_row_is_rewritten_but_an_existing_sealed_record_is_never_touched() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      PlannerStores stores = PlannerStores.over(pool.dataSource());
      FakeBaseline baseline = baseline();
      backfill(baseline, new FakeTopics(), stores, 10).run(RUN);
      SealedDayRecord recordBefore = stores.sealedDays().find(W8eBaselines.id(U_MAIN + ":d1")).orElseThrow();

      // a post-seal legacy edit (C7): t1 of the sealed day d1 completed after the seal
      W8eBaselines.Builder changed = main();
      int i = changed.tasks.indexOf(changed.tasks.stream().filter(t -> t.taskId().equals(changed.taskId("t1"))).findFirst().orElseThrow());
      PlannerTaskRow edited = W8eBaselines.withStatus(U_MAIN, changed.tasks.get(i), "tamamlandi", "2026-07-21T09:00:00.000000Z");
      changed.tasks.set(i, edited);
      baseline.put(changed.build());

      String t1Before = task(stores, U_MAIN, "t1").rowSha256();
      PlannerBackfillSummary s = backfill(baseline, new FakeTopics(), stores, 10).run("w8e-run-2");
      assertThat(s.mirrorRowsWritten()).as("only the changed row").isEqualTo(1);
      assertThat(s.sealedRecordsWritten()).isZero();
      assertThat(stores.mirrors().findTask(edited.taskId()).orElseThrow().rowSha256()).isEqualTo(edited.rowSha256());
      assertThat(stores.mirrors().findTask(edited.taskId()).orElseThrow().status()).isEqualTo("tamamlandi");
      assertThat(stores.sealedDays().find(W8eBaselines.id(U_MAIN + ":d1")).orElseThrow()).isEqualTo(recordBefore);
      // ... and the post-seal change is logged (T7: mirrored exactly AND logged), at the page's watermark (D-W8-A-15)
      assertThat(stores.sealedDays().postSealChangesOf(W8eBaselines.id(U_MAIN + ":d1")))
          .extracting(c -> c.legacyTaskId() + "/" + c.sourcePosition() + "/" + c.cause() + "/" + c.rowSha256Before() + "/" + c.rowSha256After())
          .containsExactly(edited.taskId() + "/42/" + ChangeCause.REBASELINED + "/" + t1Before + "/" + edited.rowSha256());
    }
  }

  @Test
  void a_re_baseline_of_a_sealed_day_logs_one_rebaselined_row_per_changed_row_at_its_watermark_so_check_3_sees_the_change() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcClient owner = p.owner();
      PlannerStores stores = PlannerStores.over(pool.dataSource());
      FakeBaseline baseline = baseline();
      backfill(baseline, new FakeTopics(), stores, 10).run(RUN);
      UUID d1 = W8eBaselines.id(U_MAIN + ":d1");
      UUID d2 = W8eBaselines.id(U_MAIN + ":d2");
      UUID d3 = W8eBaselines.id(U_MAIN + ":d3");
      SealedDayRecord recordBefore = stores.sealedDays().find(d1).orElseThrow();
      String d1Before = stores.mirrors().findDay(d1).orElseThrow().rowSha256();
      String t1Before = task(stores, U_MAIN, "t1").rowSha256();
      String t2Before = task(stores, U_MAIN, "t2").rowSha256();
      assertThat(count(owner, "planner_post_seal_change")).isZero();

      // the halt gap: legacy changed the sealed day d1 (its day row, two of its tasks, one task added after the seal) and
      // the open day d3; the sealed empty day d2 is unchanged. The re-baseline page is read at watermark 60.
      W8eBaselines.Builder changed = main().positions(9, 60);
      changed.days.set(0, W8eBaselines.day(U_MAIN, d1, "2026-07-15", 1, "temel", false, "Günün notu — ğüşöçı \"alıntı\"\n",
          "düzeltme sonrası", "2026-07-20T10:00:00.000000Z", CLOSED_D1, W8eBaselines.TS, "2026-07-20T10:00:00.000000Z"));
      for (String name : List.of("t1", "t2", "t4")) {
        int i = indexOf(changed, name);
        changed.tasks.set(i, W8eBaselines.withStatus(U_MAIN, changed.tasks.get(i), "tamamlandi", "2026-07-21T09:00:00.000000Z"));
      }
      changed.task("t7", "d1", "matematik", "mat-sayilar", 3);
      LearnerPlannerBaseline page = changed.build();
      baseline.put(page);
      String d1After = page.days().get(0).rowSha256();
      assertThat(d1After).isNotEqualTo(d1Before);

      // the false-DRIFT precondition: the record (seal point) no longer equals d1's current task set
      List<String> d1Now = new ArrayList<>();
      page.tasks().stream().filter(t -> t.programDayId().equals(d1)).forEach(t -> d1Now.add(t.rowSha256()));
      assertThat(recordBefore.taskSetSha256()).isNotEqualTo(independentTaskSetSha256(d1Now));

      PlannerBackfillSummary s = backfill(baseline, new FakeTopics(), stores, 10).run("w8e-run-2");
      assertThat(s.mirrorRowsWritten()).as("every main row moves to watermark 60 (4 days + 6 tasks) plus t7; only digest changes log")
          .isEqualTo(11);
      assertThat(s.sealedRecordsWritten()).isZero();
      assertThat(stores.sealedDays().find(d1).orElseThrow()).as("the record is never updated").isEqualTo(recordBefore);
      assertThat(stores.mirrors().findDay(d1).orElseThrow().rowSha256()).isEqualTo(d1After);

      // one rebaselined row per changed row of the sealed day, all at the shared watermark 60 (several rows, one position);
      // W8-K check 3 compares the task set only for a sealed day with zero post-seal rows, so d1 is no longer a false DRIFT
      List<PostSealChange> log = stores.sealedDays().postSealChangesOf(d1);
      assertThat(log).extracting(c -> c.legacyTaskId() + "/" + c.rowSha256Before() + "/" + c.rowSha256After())
          .containsExactly(expectedRebaselineOrder(
              null + "/" + d1Before + "/" + d1After,
              changed.taskId("t1") + "/" + t1Before + "/" + page.tasks().get(indexOf(changed, "t1")).rowSha256(),
              changed.taskId("t2") + "/" + t2Before + "/" + page.tasks().get(indexOf(changed, "t2")).rowSha256(),
              changed.taskId("t7") + "/" + null + "/" + page.tasks().get(indexOf(changed, "t7")).rowSha256()));
      for (PostSealChange c : log) {
        assertThat(c.sourcePosition()).isEqualTo(60);
        assertThat(c.cause()).isEqualTo(ChangeCause.REBASELINED);
        assertThat(c.origin()).isEqualTo(PlannerOrigin.MIGRATION_BASELINE);
        assertThat(c.migratedAt()).isNotNull();
      }
      assertThat(stores.sealedDays().postSealChangesOf(d2)).as("an unchanged sealed day logs nothing").isEmpty();
      assertThat(stores.sealedDays().postSealChangesOf(d3)).as("an unsealed day is never in the post-seal log").isEmpty();
      assertThat(count(owner, "planner_post_seal_change")).isEqualTo(4);

      // W8-K check 3 itself over the re-baselined state, when W8-K's code is on the classpath (looked up reflectively so
      // this W8-E test never compiles against a sibling slice): with zero post-seal counts (what the backfill wrote before
      // D-W8-A-15) d1 is a false SEALED_TASK_SET_MISMATCH; with the counts the store now holds it is not, and nothing else
      // is reported. Without W8-K's class the rows asserted above are the evidence.
      List<SealedDayRecord> records = stores.sealedDays().sealedOf(U_MAIN);
      Map<UUID, Integer> noLog = Map.of();
      Map<UUID, Integer> storedLog = new java.util.HashMap<>();
      for (UUID day : List.of(d1, d2, W8eBaselines.id(U_MAIN + ":dU"))) {
        storedLog.put(day, stores.sealedDays().postSealChangesOf(day).size());
      }
      List<String> withoutLog = w8kCheck3(page, records, noLog);
      if (withoutLog != null) {
        assertThat(withoutLog).as("the false DRIFT this hand-off removes").containsExactly("SEALED_TASK_SET_MISMATCH@day:" + d1);
        assertThat(w8kCheck3(page, records, storedLog)).as("check 3 sees d1 as changed after its seal").isEmpty();
      }

      // a re-run over the same legacy state (new run key) writes nothing, post-seal log included
      String before = fingerprint(owner);
      PlannerBackfillSummary again = backfill(baseline, new FakeTopics(), stores, 10).run("w8e-run-3");
      assertThat(again.imported()).isEqualTo(2);
      assertThat(again.mirrorRowsWritten()).isZero();
      assertThat(fingerprint(owner)).isEqualTo(before);
      assertThat(count(owner, "planner_post_seal_change")).isEqualTo(4);
    }
  }

  @Test
  void a_re_baseline_that_must_log_a_sealed_day_change_at_watermark_0_is_rejected_integrity_violation_and_the_run_goes_on() {
    UUID u = UUID.fromString("30000000-0000-4000-8000-000000000002");
    UUID later = UUID.fromString("30000000-0000-4000-8000-000000000003");
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcClient owner = p.owner();
      PlannerStores stores = PlannerStores.over(pool.dataSource());
      FakeBaseline baseline =
          new FakeBaseline()
              .put(W8eBaselines.learner(u).positions(0, 0).day("z", "2026-07-15", 1, CLOSED_D1).task("z1", "z", "mat", "mat-1", 0)
                  .task("z2", "z", "mat", "mat-2", 1).build())
              .put(W8eBaselines.learner(later).positions(0, 0).day("y", "2026-07-15", 1, null).task("y1", "y", "mat", "mat-1", 0)
                  .build());
      backfill(baseline, new FakeTopics(), stores, 1).run(RUN);
      String day = stores.mirrors().findDay(W8eBaselines.id(u + ":z")).orElseThrow().rowSha256();
      String z1 = task(stores, u, "z1").rowSha256();
      String z2 = task(stores, u, "z2").rowSha256();

      // legacy changed two tasks of the sealed day but no fact exists yet (watermark 0): no position can key the
      // post-seal rows. The later learner (next keyset page) changed too and must still be imported.
      W8eBaselines.Builder changed = W8eBaselines.learner(u).positions(0, 0).day("z", "2026-07-15", 1, CLOSED_D1)
          .task("z1", "z", "mat", "mat-1", 0).task("z2", "z", "mat", "mat-2", 1);
      for (int i = 0; i < 2; i++) {
        changed.tasks.set(i, W8eBaselines.withStatus(u, changed.tasks.get(i), "tamamlandi", "2026-07-21T09:00:00.000000Z"));
      }
      baseline.put(changed.build());
      W8eBaselines.Builder laterChanged =
          W8eBaselines.learner(later).positions(0, 0).day("y", "2026-07-15", 1, null).task("y1", "y", "mat", "mat-1", 0);
      laterChanged.tasks.set(0, W8eBaselines.withStatus(later, laterChanged.tasks.get(0), "tamamlandi", "2026-07-21T09:00:00.000000Z"));
      baseline.put(laterChanged.build());

      PlannerBackfillSummary s = backfill(baseline, new FakeTopics(), stores, 1).run("w8e-run-2");
      assertThat(s.rejected(RejectionReason.INTEGRITY_VIOLATION)).isEqualTo(1);
      assertThat(s.imported()).as("only the later learner").isEqualTo(1);
      assertThat(s.mirrorRowsWritten()).as("only the later learner's changed task").isEqualTo(1);
      var checkpoint = stores.backfill().checkpoint("w8e-run-2", u).orElseThrow();
      assertThat(checkpoint.status()).isEqualTo(CheckpointStatus.REJECTED);
      assertThat(checkpoint.rejectionReason()).isEqualTo(RejectionReason.INTEGRITY_VIOLATION);
      assertThat(stores.backfill().checkpoint("w8e-run-2", later).orElseThrow().status()).isEqualTo(CheckpointStatus.COMPLETED);
      assertThat(stores.backfill().run("w8e-run-2").orElseThrow().status()).as("the run completes").isEqualTo(RunStatus.COMPLETED);
      // fail closed: nothing of the rejected learner overwritten (its mirror keeps the imported state), nothing logged
      assertThat(stores.mirrors().findDay(W8eBaselines.id(u + ":z")).orElseThrow().rowSha256()).isEqualTo(day);
      assertThat(task(stores, u, "z1").rowSha256()).isEqualTo(z1);
      assertThat(task(stores, u, "z2").rowSha256()).isEqualTo(z2);
      assertThat(count(owner, "planner_post_seal_change")).isZero();
      assertThat(task(stores, later, "y1").rowSha256()).isEqualTo(laterChanged.tasks.get(0).rowSha256());

      // once a fact position exists, a new run key imports the same change and logs BOTH changed rows at that watermark
      W8eBaselines.Builder keyed = W8eBaselines.learner(u).positions(1, 5).day("z", "2026-07-15", 1, CLOSED_D1)
          .task("z1", "z", "mat", "mat-1", 0).task("z2", "z", "mat", "mat-2", 1);
      for (int i = 0; i < 2; i++) {
        keyed.tasks.set(i, W8eBaselines.withStatus(u, keyed.tasks.get(i), "tamamlandi", "2026-07-21T09:00:00.000000Z"));
      }
      baseline.put(keyed.build());
      PlannerBackfillSummary k = backfill(baseline, new FakeTopics(), stores, 1).run("w8e-run-3");
      assertThat(k.rejectedTotal()).isZero();
      assertThat(stores.sealedDays().postSealChangesOf(W8eBaselines.id(u + ":z")))
          .extracting(c -> c.legacyTaskId() + "/" + c.sourcePosition() + "/" + c.cause() + "/" + c.rowSha256Before() + "/" + c.rowSha256After())
          .containsExactly(expectedRebaselineOrder(
              keyed.taskId("z1") + "/5/" + ChangeCause.REBASELINED + "/" + z1 + "/" + keyed.tasks.get(0).rowSha256(),
              keyed.taskId("z2") + "/5/" + ChangeCause.REBASELINED + "/" + z2 + "/" + keyed.tasks.get(1).rowSha256()));
    }
  }

  // ================================================================================================ failure + resume

  @Test
  void a_mid_page_failure_keeps_earlier_learners_and_leaves_the_failing_learner_in_progress_until_a_re_run_completes_it() {
    UUID f1 = UUID.fromString("20000000-0000-4000-8000-0000000000a1");
    UUID f2 = UUID.fromString("20000000-0000-4000-8000-0000000000a2");
    UUID f3 = UUID.fromString("20000000-0000-4000-8000-0000000000a3");
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcClient owner = p.owner();
      PlannerStores stores = PlannerStores.over(pool.dataSource());
      FakeBaseline baseline = new FakeBaseline();
      baseline.put(W8eBaselines.learner(f1).positions(1, 5).day("a", "2026-07-15", 1, CLOSED_D1).task("a1", "a", "mat", "mat-1", 0).build());
      baseline.put(W8eBaselines.learner(f2).positions(2, 6).day("b", "2026-07-15", 1, CLOSED_D1).task("b0", "b", "mat", "mat-2", 0)
          .task("b1", "b", "mat", "boom-x", 1).build());
      baseline.put(W8eBaselines.learner(f3).positions(3, 7).day("c", "2026-07-15", 1, null).task("c1", "c", "mat", "mat-3", 0).build());
      FakeTopics topics = new FakeTopics();

      assertThatThrownBy(() -> backfill(baseline, topics, stores, 3).run(RUN))
          .isInstanceOf(IllegalStateException.class)
          .hasMessageContaining("synthetic topic resolution failure");

      assertThat(stores.backfill().checkpoint(RUN, f1).orElseThrow().status()).isEqualTo(CheckpointStatus.COMPLETED);
      assertThat(userRows(owner, f1)).as("the earlier learner stays committed").isEqualTo(2 + 1);
      var failing = stores.backfill().checkpoint(RUN, f2).orElseThrow();
      assertThat(failing.status()).isEqualTo(CheckpointStatus.IN_PROGRESS);
      assertThat(failing.watermark().plannerFactStream()).isEqualTo(6);
      assertThat(userRows(owner, f2)).as("the failing learner's import rolled back as a whole").isZero();
      assertThat(stores.backfill().checkpoint(RUN, f3)).isEmpty();
      assertThat(stores.backfill().run(RUN).orElseThrow().status()).isEqualTo(RunStatus.IN_PROGRESS);

      topics.failOnBoom = false;
      PlannerBackfillSummary resumed = backfill(baseline, topics, stores, 3).run(RUN);
      assertThat(resumed.skipped()).isEqualTo(1);
      assertThat(resumed.imported()).isEqualTo(2);
      assertThat(stores.backfill().checkpoint(RUN, f2).orElseThrow().status()).isEqualTo(CheckpointStatus.COMPLETED);
      assertThat(stores.backfill().checkpoint(RUN, f3).orElseThrow().status()).isEqualTo(CheckpointStatus.COMPLETED);
      assertThat(userRows(owner, f2)).isEqualTo(3 + 1);
      var run = stores.backfill().run(RUN).orElseThrow();
      assertThat(run.status()).isEqualTo(RunStatus.COMPLETED);
      assertThat(run.importedCount()).isEqualTo(3);
      assertThat(run.rejectedCount()).isZero();
    }
  }

  @Test
  void a_new_run_key_cannot_settle_a_learner_left_in_progress_by_another_run_until_that_run_resumes() {
    UUID f1 = UUID.fromString("20000000-0000-4000-8000-0000000000b1");
    UUID f2 = UUID.fromString("20000000-0000-4000-8000-0000000000b2");
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource();
        ContextBoundDataSource runtimePool = p.newRuntimeDataSource()) {
      JdbcClient owner = p.owner();
      PlannerStores stores = PlannerStores.over(pool.dataSource());
      JdbcPlannerShadowCursorStore cursors = new JdbcPlannerShadowCursorStore(runtimePool.dataSource());
      FakeBaseline baseline = new FakeBaseline();
      baseline.put(W8eBaselines.learner(f1).positions(1, 5).day("a", "2026-07-15", 1, null).task("a1", "a", "mat", "mat-1", 0).build());
      baseline.put(W8eBaselines.learner(f2).positions(2, 6).day("b", "2026-07-15", 1, null).task("b1", "b", "mat", "boom-x", 0).build());
      FakeTopics topics = new FakeTopics();

      // key A fails on f2 and is abandoned: (A, f2) stays in_progress
      assertThatThrownBy(() -> backfill(baseline, topics, stores, 2).run("w8e-run-a")).hasMessageContaining("synthetic topic");
      assertThat(stores.backfill().checkpoint("w8e-run-a", f2).orElseThrow().status()).isEqualTo(CheckpointStatus.IN_PROGRESS);

      // key B: f1 settles, f2 is refused (fail closed) instead of leaving (A, f2) in_progress beside a completed (B, f2)
      topics.failOnBoom = false;
      assertThatThrownBy(() -> backfill(baseline, topics, stores, 2).run("w8e-run-b"))
          .isInstanceOf(PlannerStoreException.class)
          .hasMessageContaining("in run w8e-run-a")
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo(PlannerStoreException.CONFLICT));
      assertThat(stores.backfill().checkpoint("w8e-run-b", f1).orElseThrow().status()).isEqualTo(CheckpointStatus.COMPLETED);
      assertThat(stores.backfill().checkpoint("w8e-run-b", f2)).isEmpty();
      assertThat(userRows(owner, f2)).isZero();
      assertThatThrownBy(() -> cursors.open("planner-shadow", f2))
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo("PS001"));

      // resuming A settles f2; then B completes, and no in_progress checkpoint is left anywhere
      assertThat(backfill(baseline, topics, stores, 2).run("w8e-run-a").imported()).isEqualTo(1);
      PlannerBackfillSummary b = backfill(baseline, topics, stores, 2).run("w8e-run-b");
      assertThat(b.skipped()).isEqualTo(1);
      assertThat(b.imported()).isEqualTo(1);
      assertThat(stores.backfill().run("w8e-run-b").orElseThrow().status()).isEqualTo(RunStatus.COMPLETED);
      assertThat(owner.sql("SELECT count(*) FROM planner.planner_backfill_checkpoint WHERE status = 'in_progress'").query(Integer.class)
          .single()).isZero();
      assertThat(cursors.open("planner-shadow", f2).baseWatermark()).isEqualTo(6);
    }
  }

  @Test
  void a_baseline_older_than_a_shadow_applied_row_is_refused_and_a_fresh_page_completes_the_learner() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      PlannerStores stores = PlannerStores.over(pool.dataSource());
      FakeBaseline baseline = baseline();
      backfill(baseline, new FakeTopics(), stores, 10).run(RUN);

      // the shadow applied fact 50 to t1 (LIVE_TAIL, digest-only text) after the page at watermark 42 was read
      W8eBaselines.Builder later = main().positions(8, 50);
      int i = later.tasks.indexOf(later.tasks.stream().filter(t -> t.taskId().equals(later.taskId("t1"))).findFirst().orElseThrow());
      PlannerTaskRow edited = W8eBaselines.withStatus(U_MAIN, later.tasks.get(i), "tamamlandi", "2026-07-21T09:00:00.000000Z");
      later.tasks.set(i, edited);
      TaskMirror m = task(stores, U_MAIN, "t1");
      TaskMirror tail = new TaskMirror(m.legacyTaskId(), m.userId(), m.preparationId(), m.legacyDayId(), m.subjectKey(), m.topicKey(),
          m.topicKeyOversize(), m.curriculumTopicId(), m.type(), null, m.titleDigest(), m.targetQuestions(), "tamamlandi",
          m.carriedFromTaskId(), m.carryCount(), m.sortOrder(), edited.completedAt(), m.createdAt(), edited.updatedAt(), null,
          m.cancelNoteDigest(), edited.rowSha256(), 50, PlannerOrigin.LIVE_TAIL, null);
      assertThat(stores.mirrors().upsertTask(tail, java.time.Instant.now())).isTrue();

      // a new run key still serving the page at watermark 42: refused, nothing moved back, the learner stays in_progress
      assertThatThrownBy(() -> backfill(baseline, new FakeTopics(), stores, 10).run("w8e-run-2"))
          .isInstanceOf(PlannerStoreException.class)
          .satisfies(e -> assertThat(((PlannerStoreException) e).sqlState()).isEqualTo(PlannerStoreException.STALE_POSITION));
      TaskMirror kept = task(stores, U_MAIN, "t1");
      assertThat(kept.sourcePosition()).isEqualTo(50);
      assertThat(kept.origin()).isEqualTo(PlannerOrigin.LIVE_TAIL);
      assertThat(kept.status()).isEqualTo("tamamlandi");
      assertThat(stores.backfill().checkpoint("w8e-run-2", U_MAIN).orElseThrow().status()).isEqualTo(CheckpointStatus.IN_PROGRESS);
      assertThat(stores.mirrors().findDay(W8eBaselines.id(U_MAIN + ":d3")).orElseThrow().sourcePosition())
          .as("the learner's data rolled back as a whole").isEqualTo(42);

      // the re-run reads a fresh page (watermark 50): the learner completes at the newer state
      baseline.put(later.build());
      backfill(baseline, new FakeTopics(), stores, 10).run("w8e-run-2");
      assertThat(stores.backfill().checkpoint("w8e-run-2", U_MAIN).orElseThrow().status()).isEqualTo(CheckpointStatus.COMPLETED);
      TaskMirror rebased = task(stores, U_MAIN, "t1");
      assertThat(rebased.sourcePosition()).isEqualTo(50);
      assertThat(rebased.origin()).isEqualTo(PlannerOrigin.MIGRATION_BASELINE);
      assertThat(rebased.rowSha256()).isEqualTo(edited.rowSha256());
      assertThat(rebased.title()).as("the baseline restores the raw text").isEqualTo(edited.title());
    }
  }

  @Test
  void a_baseline_row_whose_digest_does_not_match_its_state_fails_closed_with_nothing_imported() {
    UUID u = UUID.fromString("30000000-0000-4000-8000-000000000001");
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcClient owner = p.owner();
      PlannerStores stores = PlannerStores.over(pool.dataSource());
      W8eBaselines.Builder b = W8eBaselines.learner(u).positions(0, 4).day("x", "2026-07-15", 1, null).task("x1", "x", "mat", "mat-1", 0);
      b.tasks.set(0, W8eBaselines.withSha(b.tasks.get(0), "f".repeat(64)));
      FakeBaseline baseline = new FakeBaseline().put(b.build());

      assertThatThrownBy(() -> backfill(baseline, new FakeTopics(), stores, 1).run(RUN))
          .isInstanceOf(IllegalStateException.class)
          .hasMessageContaining("rowSha256");
      assertThat(stores.backfill().checkpoint(RUN, u).orElseThrow().status()).isEqualTo(CheckpointStatus.IN_PROGRESS);
      assertThat(userRows(owner, u)).isZero();
    }
  }

  @Test
  void a_baseline_page_for_another_keyset_cursor_fails_closed() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      PlannerStores stores = PlannerStores.over(pool.dataSource());
      FakeBaseline real = baseline();
      // answers every request as if it were the first page: the cursor never advances
      dev.kpssos.platform.planner.port.PlannerBaselinePort stuck = (after, limit) -> real.fetchPage(null, limit);
      PlannerBackfill b = PlannerBackfill.over(stuck, eligibility(), preparations(), new FakeTopics(), stores, Clock.systemUTC(), 2);
      assertThatThrownBy(() -> b.run(RUN)).isInstanceOf(IllegalStateException.class).hasMessageContaining("keyset cursor");
      assertThat(stores.backfill().run(RUN).orElseThrow().status()).isEqualTo(RunStatus.IN_PROGRESS);
      assertThatThrownBy(() -> backfill(real, new FakeTopics(), stores, 11)).isInstanceOf(IllegalArgumentException.class);
      assertThatThrownBy(() -> backfill(real, new FakeTopics(), stores, 0)).isInstanceOf(IllegalArgumentException.class);
    }
  }

  // ================================================================================================ helpers

  static final String W8K_LEARNER_CHECKS = "dev.kpssos.platform.planner.parity.PlannerLearnerChecks";

  /**
   * W8-K's check 3 ({@code PlannerLearnerChecks.sealedHistory(page, records, postSealCounts)}) as {@code code@ref} findings,
   * or {@code null} when W8-K's class is not on the classpath. Reflective on purpose: W8-E is committed before W8-K, so its
   * test may not compile against W8-K's code. A present class without that entry point fails (the bite must be updated).
   */
  static List<String> w8kCheck3(LearnerPlannerBaseline page, List<SealedDayRecord> records, Map<UUID, Integer> postSealCounts) {
    Class<?> checks;
    try {
      checks = Class.forName(W8K_LEARNER_CHECKS);
    } catch (ClassNotFoundException absent) {
      return null;
    }
    try {
      java.lang.reflect.Method m = checks.getMethod("sealedHistory", LearnerPlannerBaseline.class, java.util.Collection.class, Map.class);
      Object outcome = m.invoke(null, page, records, postSealCounts);
      List<?> findings = (List<?>) outcome.getClass().getMethod("findings").invoke(outcome);
      List<String> out = new ArrayList<>();
      for (Object f : findings) {
        out.add(f.getClass().getMethod("code").invoke(f) + "@" + f.getClass().getMethod("ref").invoke(f));
      }
      return out;
    } catch (ReflectiveOperationException e) {
      throw new AssertionError("W8-K's check 3 entry point is not sealedHistory(page, records, postSealCounts); update this bite", e);
    }
  }

  static int indexOf(W8eBaselines.Builder b, String taskName) {
    UUID id = b.taskId(taskName);
    for (int i = 0; i < b.tasks.size(); i++) {
      if (b.tasks.get(i).taskId().equals(id)) {
        return i;
      }
    }
    throw new IllegalArgumentException(taskName);
  }

  /** The store order of rows sharing one position and origin: the day row (NULL task) first, then by legacy task id. */
  static String[] expectedRebaselineOrder(String... taskSlashRest) {
    List<String> rows = new ArrayList<>(List.of(taskSlashRest));
    rows.sort((a, b) -> {
      String ta = a.substring(0, a.indexOf('/'));
      String tb = b.substring(0, b.indexOf('/'));
      if (ta.equals("null") || tb.equals("null")) {
        return ta.equals("null") ? (tb.equals("null") ? 0 : -1) : 1;
      }
      return uuidPgOrder(UUID.fromString(ta), UUID.fromString(tb));
    });
    return rows.toArray(String[]::new);
  }

  /** PostgreSQL orders uuids by their unsigned bytes (Java's UUID.compareTo compares signed longs). */
  static int uuidPgOrder(UUID a, UUID b) {
    int c = Long.compareUnsigned(a.getMostSignificantBits(), b.getMostSignificantBits());
    return c != 0 ? c : Long.compareUnsigned(a.getLeastSignificantBits(), b.getLeastSignificantBits());
  }

  static TaskMirror task(PlannerStores stores, UUID user, String name) {
    return stores.mirrors().findTask(W8eBaselines.id(user + ":" + name)).orElseThrow();
  }

  static int count(JdbcClient owner, String table) {
    return owner.sql("SELECT count(*) FROM planner." + table).query(Integer.class).single();
  }

  static int userRows(JdbcClient owner, UUID user) {
    return owner.sql(
            "SELECT (SELECT count(*) FROM planner.planner_program_day WHERE user_id = :u)"
                + " + (SELECT count(*) FROM planner.planner_task WHERE user_id = :u)"
                + " + (SELECT count(*) FROM planner.planner_sealed_day WHERE user_id = :u)"
                + " + (SELECT count(*) FROM planner.planner_unmapped WHERE user_id = :u)")
        .param("u", user)
        .query(Integer.class)
        .single();
  }

  /** Every mirror / sealed row in full, write times included (a re-run that writes nothing leaves it identical). */
  static String fingerprint(JdbcClient owner) {
    return owner.sql(
            "SELECT coalesce((SELECT string_agg(to_jsonb(d)::text, '|' ORDER BY d.legacy_day_id) FROM planner.planner_program_day d), '')"
                + " || '#' || coalesce((SELECT string_agg(to_jsonb(t)::text, '|' ORDER BY t.legacy_task_id) FROM planner.planner_task t), '')"
                + " || '#' || coalesce((SELECT string_agg(to_jsonb(s)::text, '|' ORDER BY s.legacy_day_id) FROM planner.planner_sealed_day s), '')")
        .query(String.class)
        .single();
  }

  /** sha256 of the canonical JSON array of the sorted task digests, computed here without W8-D's code. */
  static String independentTaskSetSha256(List<String> shas) {
    List<String> sorted = new ArrayList<>(shas);
    sorted.sort(null);
    StringBuilder json = new StringBuilder("[");
    for (int i = 0; i < sorted.size(); i++) {
      json.append(i == 0 ? "" : ",").append('"').append(sorted.get(i)).append('"');
    }
    json.append(']');
    return sha256Hex(json.toString().getBytes(StandardCharsets.UTF_8));
  }

  static String sha256Hex(byte[] bytes) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }
}
