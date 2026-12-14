package dev.kpssos.platform.planner.parity;

import static dev.kpssos.platform.planner.parity.ParityTestWorld.SEAL_TS;
import static dev.kpssos.platform.planner.parity.ParityTestWorld.day;
import static dev.kpssos.platform.planner.parity.ParityTestWorld.id;
import static dev.kpssos.platform.planner.parity.ParityTestWorld.task;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.planner.parity.PlannerParityReport.Check;
import dev.kpssos.platform.planner.parity.PlannerParityReport.Finding;
import dev.kpssos.platform.planner.parity.PlannerParityReport.LearnerResult;
import dev.kpssos.platform.planner.parity.PlannerParityReport.LearnerStatus;
import dev.kpssos.platform.planner.parity.PlannerParityReport.NotComparedReason;
import dev.kpssos.platform.planner.parity.PlannerParityReport.Verdict;
import dev.kpssos.platform.planner.parity.PlannerRecordedFactPort.CarryInput;
import dev.kpssos.platform.planner.parity.PlannerRecordedFactPort.RecordedTaskFact;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import dev.kpssos.platform.planner.store.PlannerBackfillStore;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.TaskMirror;
import dev.kpssos.platform.planner.store.PlannerParityStore;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore;
import dev.kpssos.platform.planner.store.PlannerWatermark;
import dev.kpssos.platform.planner.store.SealedDayStore;
import dev.kpssos.platform.planner.store.PlannerOrigin;
import java.io.IOException;
import java.io.InputStream;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W8-K — the reconciler over fakes (WAVE8_EXECUTION_BRIEF §4 W8-K tests): each check CLEAN; a caught-up learner whose
 * rows carry older {@code source_position}s is compared (not LAGGING); a cursor one below the page is LAGGING; one changed
 * mirror byte is DRIFT naming the row; a removed link is ledger DRIFT; a missing sealed record is DRIFT; an import
 * anomaly is CLEAN with its count; zero learners is NO_COMPARABLE_LEARNERS; plus the position / shadow gates, replay and
 * program-output bites, and the report-row mapping.
 */
class PlannerParityReconcilerTest {

  static final LocalDate AS_OF = LocalDate.of(2026, 7, 20);
  static final ProgramSliceCorpus CORPUS = corpus();

  static ProgramSliceCorpus corpus() {
    try (InputStream in = PlannerParityReconcilerTest.class.getResourceAsStream("/w8q/planner-differential-corpus.json")) {
      return ProgramSliceCorpus.parse(in.readAllBytes());
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }

  /** A learner exercising every check: a sealed day, carryover + rest-day links (one C19 reset), a reconcile, facts. */
  static final class Rich {
    final UUID u;
    final PlannerDayRow d1;
    final PlannerDayRow d2;
    final PlannerDayRow d3;
    final PlannerTaskRow t1;
    final PlannerTaskRow t2;
    final PlannerTaskRow t3;
    final PlannerTaskRow t1c;
    final PlannerTaskRow t4;
    final PlannerTaskRow t1r;
    final PlannerTaskRow t4r;
    final LearnerPlannerBaseline baseline;
    final List<RecordedTaskFact> facts = new ArrayList<>();

    Rich(String name, long pagePosition) {
      u = id("user:" + name);
      d1 = day(u, id(name + ":d1"), "2026-07-15", 1, false, SEAL_TS);
      d2 = day(u, id(name + ":d2"), "2026-07-16", 2, true, null);
      d3 = day(u, id(name + ":d3"), "2026-07-17", 3, false, null);
      t1 = task(u, id(name + ":t1"), d1.programDayId(), "soru_cozumu", 30, "devredildi", null, 0, 1);
      t2 = task(u, id(name + ":t2"), d1.programDayId(), "konu_calisma", null, "tamamlandi", null, 0, 2);
      t3 = task(u, id(name + ":t3"), d1.programDayId(), "soru_cozumu", 10, "tamamlandi", null, 0, 3);
      t1c = task(u, id(name + ":t1c"), d2.programDayId(), "soru_cozumu", 20, "devredildi", t1.taskId(), 1, 1);
      t4 = task(u, id(name + ":t4"), d2.programDayId(), "konu_calisma", null, "devredildi", null, 0, 2);
      t1r = task(u, id(name + ":t1r"), d3.programDayId(), "soru_cozumu", 20, "bekliyor", t1c.taskId(), 0, 1);
      t4r = task(u, id(name + ":t4r"), d3.programDayId(), "konu_calisma", null, "bekliyor", t4.taskId(), 0, 2);
      baseline = new LearnerPlannerBaseline(u, List.of(d1, d2, d3), List.of(t1, t2, t3, t1c, t4, t1r, t4r), 7, pagePosition);
      facts.add(fact(1, "c0", "provisioned", t1, "bekliyor", 0, 30, null, null, null));
      facts.add(fact(2, "c0", "provisioned", t3, "bekliyor", 0, 10, null, null, null));
      facts.add(fact(3, "c1", "carryover", t1, "devredildi", 0, 30, null, new CarryInput(10, 0, 30), null));
      facts.add(fact(4, "c1", "carryover", t1c, "bekliyor", 1, 20, null, null, null));
      facts.add(fact(5, "c2", "reconciled", t3, "tamamlandi", 0, 10, "2026-07-16T10:00:00.000000Z", null, 12L));
      facts.add(fact(6, "c3", "rest_day", t1c, "devredildi", 1, 20, null, null, null));
    }
  }

  static RecordedTaskFact fact(long pos, String corr, String cause, PlannerTaskRow t, String status, int count, Integer target, String completedAt,
      CarryInput carry, Long total) {
    return new RecordedTaskFact(pos, corr, cause, t.taskId(), t.programDayId(), t.carriedFromTaskId(), t.type(), status, target, count, completedAt, carry, total);
  }

  static PlannerParityReport run(ParityTestWorld w) throws InterruptedException {
    return w.reconciler(AS_OF, 0, new ArrayList<>(), CORPUS).run();
  }

  static LearnerResult result(PlannerParityReport r, UUID user) {
    return r.learners().stream().filter(l -> l.userId().equals(user)).findFirst().orElseThrow();
  }

  static ParityTestWorld cleanWorld(Rich rich) {
    ParityTestWorld w = new ParityTestWorld();
    w.addCaughtUp(rich.baseline, 3); // every mirror row older than the page position (10)
    w.facts.put(rich.u, rich.facts);
    UUID parked = id("user:parked");
    w.addRejected(new LearnerPlannerBaseline(parked, List.of(), List.of(), 0, 0), PlannerBackfillStore.RejectionReason.NO_BASELINE);
    return w;
  }

  @Test
  void every_check_is_clean_and_a_caught_up_learner_with_older_source_positions_is_compared() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    PlannerParityReport r = run(w);

    assertThat(r.verdict()).isEqualTo(Verdict.CLEAN);
    assertThat(r.compared()).isEqualTo(1);
    LearnerResult a = result(r, rich.u);
    assertThat(a.status()).isEqualTo(LearnerStatus.CLEAN);
    assertThat(a.findings()).isEmpty();
    assertThat(a.appliedPosition()).isEqualTo(10L);
    assertThat(w.mirrorTasks.get(rich.u)).allMatch(t -> t.sourcePosition() < a.pagePosition());
    assertThat(a.ledger().carryoverLinks()).isEqualTo(1);
    assertThat(a.ledger().restDayLinks()).isEqualTo(2);
    assertThat(a.ledger().restDayResets()).isEqualTo(1); // the C19 reset is informational
    assertThat(a.ledger().legacyAnomalyCount()).isZero();
    assertThat(a.sealed().legacySealedDays()).isEqualTo(1);
    assertThat(a.sealed().records()).isEqualTo(1);
    assertThat(a.replay().carryReplayed()).isEqualTo(1);
    assertThat(a.replay().reconcileReplayed()).isEqualTo(1);
    assertThat(a.program()).isEqualTo(PlannerParityReport.ProgramClass.IMPORTED_OR_OTHER);
    assertThat(r.program().mismatches()).isZero();
    assertThat(r.program().cases()).isEqualTo(102);
    LearnerResult parked = result(r, id("user:parked"));
    assertThat(parked.status()).isEqualTo(LearnerStatus.NOT_COMPARED);
    assertThat(parked.notComparedReason()).isEqualTo(NotComparedReason.NO_BASELINE);
    assertThat(r.notComparedByReason().get(NotComparedReason.NO_BASELINE)).isEqualTo(1);
    // deterministic artifact
    assertThat(run(cleanWorld(new Rich("a", 10))).toJson()).isEqualTo(r.toJson());
  }

  @Test
  void a_cursor_one_below_the_page_is_lagging_and_retried() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    Rich lag = new Rich("lag", 10);
    w.addCaughtUp(lag.baseline, 3);
    w.cursor(lag.u, 9, PlannerShadowCursorStore.CursorStatus.HOLDING);
    List<Duration> sleeps = new ArrayList<>();
    PlannerParityReport r = w.reconciler(AS_OF, 2, sleeps, CORPUS).run();

    LearnerResult l = result(r, lag.u);
    assertThat(l.status()).isEqualTo(LearnerStatus.NOT_COMPARED);
    assertThat(l.notComparedReason()).isEqualTo(NotComparedReason.LAGGING);
    assertThat(l.appliedPosition()).isEqualTo(9L);
    assertThat(r.verdict()).isEqualTo(Verdict.NOT_COMPARED);
    assertThat(sleeps).hasSize(2);
    assertThat(r.recordable()).isFalse();
    assertThatThrownBy(() -> r.toParityReport(50)).isInstanceOf(IllegalStateException.class);
  }

  @Test
  void spring_ahead_of_the_source_is_drift() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    w.cursor(rich.u, 11, PlannerShadowCursorStore.CursorStatus.OPEN);
    PlannerParityReport r = run(w);
    assertThat(result(r, rich.u).findings()).containsExactly(new Finding(Check.POSITION, "SPRING_AHEAD_OF_SOURCE", "user:" + rich.u));
    assertThat(r.verdict()).isEqualTo(Verdict.DRIFT);
  }

  @Test
  void one_changed_mirror_byte_is_drift_naming_the_row() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    List<TaskMirror> tasks = w.mirrorTasks.get(rich.u);
    int i = tasks.indexOf(tasks.stream().filter(t -> t.legacyTaskId().equals(rich.t2.taskId())).findFirst().orElseThrow());
    tasks.set(i, ParityTestWorld.withStatusKeepingSha(tasks.get(i), "iptal"));
    PlannerParityReport r = run(w);

    assertThat(r.verdict()).isEqualTo(Verdict.DRIFT);
    assertThat(result(r, rich.u).findings())
        .contains(new Finding(Check.ACTIVE_STATE, "MIRROR_ROW_STATE_MISMATCH", "task:" + rich.t2.taskId()));
    assertThat(r.toParityReport(50).driftCount()).isEqualTo(1);
  }

  @Test
  void a_mirror_row_with_another_row_sha256_or_a_missing_or_extra_row_is_drift() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    List<TaskMirror> tasks = w.mirrorTasks.get(rich.u);
    tasks.removeIf(t -> t.legacyTaskId().equals(rich.t2.taskId()));
    PlannerTaskRow ghost = task(rich.u, id("ghost"), rich.d1.programDayId(), "konu_calisma", null, "bekliyor", null, 0, 9);
    tasks.add(ParityTestWorld.mirrorOf(rich.u, ghost, 3));
    PlannerParityReport r = run(w);
    assertThat(result(r, rich.u).findings())
        .contains(
            new Finding(Check.ACTIVE_STATE, "MIRROR_ROW_MISSING", "task:" + rich.t2.taskId()),
            new Finding(Check.ACTIVE_STATE, "MIRROR_ROW_EXTRA", "task:" + ghost.taskId()));
  }

  @Test
  void a_removed_link_is_ledger_drift() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    List<TaskMirror> tasks = w.mirrorTasks.get(rich.u);
    int i = tasks.indexOf(tasks.stream().filter(t -> t.legacyTaskId().equals(rich.t4r.taskId())).findFirst().orElseThrow());
    PlannerTaskRow unlinked = ParityTestWorld.withSha(rich.u, new PlannerTaskRow(rich.t4r.taskId(), rich.t4r.programDayId(), rich.t4r.subjectKey(),
        rich.t4r.topicKey(), null, rich.t4r.type(), rich.t4r.title(), rich.t4r.titleDigest(), null, "bekliyor", null, 0, 2, null, null, null,
        rich.t4r.createdAt(), rich.t4r.updatedAt(), ParityTestWorld.PLACEHOLDER));
    tasks.set(i, ParityTestWorld.mirrorOf(rich.u, unlinked, 3));
    PlannerParityReport r = run(w);
    assertThat(result(r, rich.u).findings())
        .contains(new Finding(Check.LEDGER, "LEDGER_LINK_MISSING_IN_SPRING", "link:" + rich.t4.taskId() + ">" + rich.t4r.taskId() + ":REST_DAY"));
    assertThat(r.driftByCheck().get(Check.LEDGER)).isEqualTo(1);
  }

  @Test
  void a_missing_sealed_record_is_drift() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    w.sealed.put(rich.u, List.of());
    PlannerParityReport r = run(w);
    assertThat(r.verdict()).isEqualTo(Verdict.DRIFT);
    assertThat(result(r, rich.u).findings())
        .containsExactly(new Finding(Check.SEALED_HISTORY, "SEALED_RECORD_MISSING", "day:" + rich.d1.programDayId()));
  }

  @Test
  void a_sealed_record_for_an_unsealed_day_or_with_another_closed_at_or_task_set_is_drift() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    SealedDayStore.SealedDayRecord good = w.sealed.get(rich.u).get(0);
    SealedDayStore.SealedDayRecord otherClosedAt = new SealedDayStore.SealedDayRecord(good.sealedRecordId(), good.legacyDayId(), good.userId(),
        good.preparationId(), good.dayDateToken(), "2026-07-17T21:00:00.000000Z", good.sealOrigin(), good.dayRowSha256(), "1".repeat(64),
        good.taskCount(), good.sourcePosition(), good.migratedAt(), good.recordedAt());
    SealedDayStore.SealedDayRecord unsealed = new SealedDayStore.SealedDayRecord(id("rec:d3"), rich.d3.programDayId(), rich.u, null,
        rich.d3.dayDate(), SEAL_TS, SealedDayStore.SealOrigin.LIVE_TAIL, rich.d3.rowSha256(), good.taskSetSha256(), 2, 5, null, ParityTestWorld.T0);
    w.sealed.put(rich.u, List.of(otherClosedAt, unsealed));
    PlannerParityReport r = run(w);
    assertThat(result(r, rich.u).findings())
        .contains(
            new Finding(Check.SEALED_HISTORY, "SEALED_CLOSED_AT_MISMATCH", "day:" + rich.d1.programDayId()),
            new Finding(Check.SEALED_HISTORY, "SEALED_TASK_SET_MISMATCH", "day:" + rich.d1.programDayId()),
            new Finding(Check.SEALED_HISTORY, "SEALED_RECORD_FOR_UNSEALED_DAY", "day:" + rich.d3.programDayId()));
  }

  @Test
  void a_post_seal_change_is_reported_and_exempts_the_task_set_comparison() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    SealedDayStore.SealedDayRecord good = w.sealed.get(rich.u).get(0);
    // the record holds the seal-point task set (2 tasks); a post-seal append added the third
    SealedDayStore.SealedDayRecord sealPoint = new SealedDayStore.SealedDayRecord(good.sealedRecordId(), good.legacyDayId(), good.userId(),
        good.preparationId(), good.dayDateToken(), good.closedAtToken(), good.sealOrigin(), good.dayRowSha256(),
        dev.kpssos.platform.planner.domain.digest.PlannerRowDigest.taskSetSha256(List.of(rich.t1.rowSha256(), rich.t2.rowSha256())), 2,
        good.sourcePosition(), good.migratedAt(), good.recordedAt());
    w.sealed.put(rich.u, List.of(sealPoint));
    w.postSeal.put(rich.d1.programDayId(), List.of(new SealedDayStore.PostSealChange(id("psc"), rich.d1.programDayId(), rich.t3.taskId(), 5,
        SealedDayStore.ChangeCause.APPENDED, null, rich.t3.rowSha256(), PlannerOrigin.LIVE_TAIL, null, ParityTestWorld.T0)));
    PlannerParityReport r = run(w);
    LearnerResult a = result(r, rich.u);
    assertThat(a.status()).isEqualTo(LearnerStatus.CLEAN);
    assertThat(a.sealed().postSealChanges()).isEqualTo(1);
    assertThat(a.sealed().daysWithPostSealChanges()).isEqualTo(1);
    assertThat(r.informational()).containsEntry("postSealChanges", 1);
  }

  @Test
  void an_import_anomaly_is_clean_with_its_count() throws InterruptedException {
    UUID u = id("user:imp");
    PlannerDayRow d = day(u, id("imp:d"), "2026-07-15", 1, false, null);
    PlannerTaskRow orphan = task(u, id("imp:t"), d.programDayId(), "konu_calisma", null, "devredildi", null, 0, 1);
    ParityTestWorld w = new ParityTestWorld();
    w.addCaughtUp(new LearnerPlannerBaseline(u, List.of(d), List.of(orphan), 2, 4), 4);
    PlannerParityReport r = run(w);
    assertThat(r.verdict()).isEqualTo(Verdict.CLEAN);
    LearnerResult l = result(r, u);
    assertThat(l.ledger().legacyAnomalies()).containsEntry("CARRIED_OUT_WITHOUT_CHILD", 1);
    assertThat(r.informational()).containsEntry("legacyLedgerAnomalies", 1);
  }

  @Test
  void zero_learners_is_no_comparable_learners_and_only_parked_learners_too() throws InterruptedException {
    ParityTestWorld empty = new ParityTestWorld();
    PlannerParityReport r = run(empty);
    assertThat(r.verdict()).isEqualTo(Verdict.NO_COMPARABLE_LEARNERS);
    assertThat(r.toParityReport(50).verdict()).isEqualTo(PlannerParityStore.ParityVerdict.NO_COMPARABLE_LEARNERS);
    assertThat(empty.pagesFetched).isEqualTo(1);

    ParityTestWorld parked = new ParityTestWorld();
    parked.addRejected(new LearnerPlannerBaseline(id("p1"), List.of(), List.of(), 0, 0), PlannerBackfillStore.RejectionReason.INELIGIBLE);
    UUID notBackfilled = id("p2");
    parked.legacy.put(notBackfilled.toString(), new LearnerPlannerBaseline(notBackfilled, List.of(), List.of(), 0, 0));
    PlannerParityReport p = run(parked);
    assertThat(p.verdict()).isEqualTo(Verdict.NO_COMPARABLE_LEARNERS);
    assertThat(result(p, id("p1")).notComparedReason()).isEqualTo(NotComparedReason.INELIGIBLE);
    assertThat(result(p, notBackfilled).notComparedReason()).isEqualTo(NotComparedReason.NOT_BACKFILLED);
  }

  @Test
  void without_a_cursor_a_completed_checkpoint_gives_the_backfill_watermark() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    w.cursors.remove(rich.u);
    w.checkpoints.put(rich.u, new PlannerBackfillStore.CheckpointRow(ParityTestWorld.RUN_KEY, rich.u, PlannerBackfillStore.CheckpointStatus.COMPLETED,
        null, new PlannerWatermark(7, 10), ParityTestWorld.T0, ParityTestWorld.T0, ParityTestWorld.T0));
    assertThat(result(run(w), rich.u).status()).isEqualTo(LearnerStatus.CLEAN);
    w.checkpoints.put(rich.u, new PlannerBackfillStore.CheckpointRow(ParityTestWorld.RUN_KEY, rich.u, PlannerBackfillStore.CheckpointStatus.IN_PROGRESS,
        null, new PlannerWatermark(7, 10), ParityTestWorld.T0, ParityTestWorld.T0, null));
    assertThat(result(run(w), rich.u).notComparedReason()).isEqualTo(NotComparedReason.BACKFILL_IN_PROGRESS);
  }

  @Test
  void a_halted_cursor_or_a_recorded_incident_is_drift() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    w.cursor(rich.u, 4, PlannerShadowCursorStore.CursorStatus.HALTED);
    w.incidents.add(new PlannerParityStore.IncidentRow(id("inc"), ParityTestWorld.CONSUMER, rich.u, PlannerShadowCursorStore.IncidentKind.SEQUENCE_GAP,
        5L, null, null, "gap", List.of(), null, ParityTestWorld.T0));
    w.incidents.add(new PlannerParityStore.IncidentRow(id("inc2"), ParityTestWorld.CONSUMER, id("stranger"),
        PlannerShadowCursorStore.IncidentKind.INVALID_FACT, null, null, null, "bad", List.of(), null, ParityTestWorld.T0));
    PlannerParityReport r = run(w);
    LearnerResult a = result(r, rich.u);
    assertThat(a.status()).isEqualTo(LearnerStatus.DRIFT);
    assertThat(a.findings()).extracting(Finding::code).containsExactly("SHADOW_HALTED", "SHADOW_INCIDENT_RECORDED");
    assertThat(r.globalFindings()).containsExactly(new Finding(Check.SHADOW, "INCIDENT_FOR_UNKNOWN_LEARNER", "user:" + id("stranger")));
    assertThat(r.verdict()).isEqualTo(Verdict.DRIFT);
  }

  @Test
  void a_replayed_input_that_does_not_give_the_post_state_is_drift() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    List<RecordedTaskFact> facts = new ArrayList<>(rich.facts);
    // the child target is not the remainder 30 - 10
    facts.set(3, fact(4, "c1", "carryover", rich.t1c, "bekliyor", 1, 25, null, null, null));
    // a reconcile below target that still says tamamlandi
    facts.set(4, fact(5, "c2", "reconciled", rich.t3, "tamamlandi", 0, 10, "2026-07-16T10:00:00.000000Z", null, 9L));
    // a rest_day fact carrying an input, and a reconciled fact without one
    facts.add(fact(7, "c4", "rest_day", rich.t4, "devredildi", 0, null, null, new CarryInput(0, 0, null), null));
    facts.add(fact(8, "c5", "reconciled", rich.t1r, "bekliyor", 0, 20, null, null, null));
    // beyond the page position: never replayed
    facts.add(fact(11, "c6", "reconciled", rich.t1r, "bekliyor", 0, 20, null, null, null));
    w.facts.put(rich.u, facts);
    LearnerResult a = result(run(w), rich.u);
    assertThat(a.findings())
        .containsExactly(
            new Finding(Check.DECISION_REPLAY, "REPLAY_CARRY_MISMATCH", "task:" + rich.t1.taskId() + "@3"),
            new Finding(Check.DECISION_REPLAY, "REPLAY_INPUT_MISSING", "task:" + rich.t1r.taskId() + "@8"),
            new Finding(Check.DECISION_REPLAY, "REPLAY_INPUT_ON_WRONG_CAUSE", "task:" + rich.t4.taskId() + "@7"),
            new Finding(Check.DECISION_REPLAY, "REPLAY_RECONCILE_MISMATCH", "task:" + rich.t3.taskId() + "@5"));
    assertThat(a.replay().factsRead()).isEqualTo(8);
  }

  @Test
  void a_carry_input_that_legacy_would_block_or_not_carry_is_drift() {
    PlannerTaskRow t = task(id("u"), id("t"), id("d"), "soru_cozumu", 30, "devredildi", null, 2, 1);
    // carryCountBefore 2 -> carry_blocked: a devredildi post-state is not what legacy decides
    var blocked = PlannerLearnerChecks.decisionReplay(List.of(fact(1, "c", "carryover", t, "devredildi", 2, 30, null, new CarryInput(10, 2, 30), null)), 5);
    assertThat(blocked.findings()).extracting(Finding::code).containsExactly("REPLAY_CARRY_MISMATCH");
    // remainder <= 0 -> no_carry
    var noCarry = PlannerLearnerChecks.decisionReplay(List.of(fact(1, "c", "carryover", t, "devredildi", 0, 30, null, new CarryInput(30, 0, 30), null)), 5);
    assertThat(noCarry.findings()).extracting(Finding::code).containsExactly("REPLAY_CARRY_MISMATCH");
    // the already-carried re-mark: no child in the write, decision carry -> clean
    var remark = PlannerLearnerChecks.decisionReplay(List.of(fact(1, "c", "carryover", t, "devredildi", 0, 30, null, new CarryInput(3, 0, 30), null)), 5);
    assertThat(remark.findings()).isEmpty();
  }

  @Test
  void a_program_slice_that_differs_from_the_corpus_is_global_drift() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    List<ProgramSliceCorpus.Case> cases = new ArrayList<>(CORPUS.cases());
    ProgramSliceCorpus.Case first = cases.get(0);
    List<Integer> wrong = new ArrayList<>(first.dayNumbers());
    wrong.remove(wrong.size() - 1);
    cases.set(0, new ProgramSliceCorpus.Case(first.startDate(), wrong, wrong.size()));
    ProgramSliceCorpus tampered = new ProgramSliceCorpus(CORPUS.sha256(), CORPUS.programSha256(), cases);
    PlannerParityReport r = w.reconciler(AS_OF, 0, new ArrayList<>(), tampered).run();
    assertThat(r.verdict()).isEqualTo(Verdict.DRIFT);
    assertThat(r.globalFindings()).containsExactly(new Finding(Check.PROGRAM_OUTPUT, "PROGRAM_SLICE_MISMATCH", "startDate:" + first.startDate()));
    assertThat(r.program().mismatches()).isEqualTo(1);
    assertThat(result(r, rich.u).status()).isEqualTo(LearnerStatus.CLEAN);
    assertThat(r.toParityReport(50).driftCount()).isEqualTo(1);
  }

  @Test
  void the_corpus_parse_fails_closed() {
    assertThatThrownBy(() -> ProgramSliceCorpus.parse("{\"program\":{\"sha256\":\"x\"},\"cases\":[]}".getBytes()))
        .isInstanceOf(IllegalStateException.class).hasMessageContaining("no getProgramSlice case");
    assertThatThrownBy(() -> ProgramSliceCorpus.parse("{\"cases\":[]}".getBytes())).isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> ProgramSliceCorpus.parse("not json".getBytes())).isInstanceOf(IllegalStateException.class);
  }

  @Test
  void record_appends_the_clean_report_through_the_parity_store() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    PlannerParityReport r = run(w);
    UUID id = PlannerParityReconciler.record(w.parityStore(), r);
    assertThat(id).isNotNull();
    PlannerParityStore.ParityReport row = w.recorded.get(0);
    assertThat(row.verdict()).isEqualTo(PlannerParityStore.ParityVerdict.CLEAN);
    assertThat(row.comparedCount()).isEqualTo(1);
    assertThat(row.notComparedCount()).isEqualTo(1);
    assertThat(row.driftCount()).isZero();
    assertThat(row.artifactSha256()).isEqualTo(r.artifactSha256());
    assertThat(row.summaryJson()).contains("\"verdict\":\"CLEAN\"").doesNotContain("Gorev");
  }

  @Test
  void a_baseline_row_whose_digest_does_not_match_is_drift() throws InterruptedException {
    Rich rich = new Rich("a", 10);
    ParityTestWorld w = cleanWorld(rich);
    LearnerPlannerBaseline b = rich.baseline;
    PlannerDayRow badDay = ParityTestWorld.withSha(rich.d3, "2".repeat(64));
    LearnerPlannerBaseline corrupted = new LearnerPlannerBaseline(b.userId(), List.of(rich.d1, rich.d2, badDay), b.tasks(), b.plannerStreamPosition(),
        b.plannerFactStreamPosition());
    w.legacy.put(rich.u.toString(), corrupted);
    assertThat(result(run(w), rich.u).findings())
        .contains(
            new Finding(Check.ACTIVE_STATE, "BASELINE_ROW_DIGEST_INVALID", "day:" + rich.d3.programDayId()),
            new Finding(Check.ACTIVE_STATE, "ROW_SHA256_MISMATCH", "day:" + rich.d3.programDayId()));
  }
}
