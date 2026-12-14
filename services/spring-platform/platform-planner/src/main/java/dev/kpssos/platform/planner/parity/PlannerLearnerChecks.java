package dev.kpssos.platform.planner.parity;

import dev.kpssos.platform.planner.domain.digest.BaselineRowStates;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import dev.kpssos.platform.planner.domain.digest.ProgramDayRowState;
import dev.kpssos.platform.planner.domain.digest.TaskRowState;
import dev.kpssos.platform.planner.domain.ledger.CarryLedger;
import dev.kpssos.platform.planner.domain.legacy.LegacyCarryDecision;
import dev.kpssos.platform.planner.domain.legacy.LegacyReconcileDecision;
import dev.kpssos.platform.planner.domain.program.ProgramSliceV1;
import dev.kpssos.platform.planner.parity.PlannerParityReport.Check;
import dev.kpssos.platform.planner.parity.PlannerParityReport.Finding;
import dev.kpssos.platform.planner.parity.PlannerParityReport.LedgerInfo;
import dev.kpssos.platform.planner.parity.PlannerParityReport.ProgramClass;
import dev.kpssos.platform.planner.parity.PlannerParityReport.ReplayInfo;
import dev.kpssos.platform.planner.parity.PlannerParityReport.SealedInfo;
import dev.kpssos.platform.planner.parity.PlannerRecordedFactPort.RecordedTaskFact;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import dev.kpssos.platform.planner.port.TextDigest;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.ProgramDayMirror;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.TaskMirror;
import dev.kpssos.platform.planner.store.SealedDayStore.SealedDayRecord;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.SortedSet;
import java.util.TreeSet;
import java.util.UUID;

/**
 * W8-K — the pure per-learner checks of the §M33 Planner reconciliation (WAVE8_EXECUTION_BRIEF §4 W8-K), each over
 * values already read: the legacy side is a fresh {@code planner.get-planner-baseline} page row set, the Spring side the
 * mirror / sealed-record / post-seal rows and the recorded facts. Every finding names a row, link or date by key only.
 * Deterministic: findings are sorted, refs are lowercase UUID text. No I/O, no clock.
 */
public final class PlannerLearnerChecks {

  private PlannerLearnerChecks() {}

  // -------------------------------------------------------------------------------------------------------------------
  // Check 1 — active state

  /**
   * Check 1: the id sets of days and tasks are equal, and per row the stored mirror {@code row_sha256} equals the page's
   * {@code rowSha256}, the mirror row state re-digests to its stored {@code row_sha256}, a kept raw text matches its
   * digest, and every page row re-digests to the producer's {@code rowSha256} (a baseline integrity failure is drift
   * too: fail closed). {@code source_position} is never read here.
   */
  public static List<Finding> activeState(
      LearnerPlannerBaseline page, Collection<ProgramDayMirror> mirrorDays, Collection<TaskMirror> mirrorTasks) {
    UUID user = page.userId();
    List<Finding> out = new ArrayList<>();
    Map<UUID, PlannerDayRow> legacyDays = new HashMap<>();
    for (PlannerDayRow d : page.days()) {
      legacyDays.put(d.programDayId(), d);
      if (!BaselineRowStates.digestMatches(user, d)) {
        out.add(finding(Check.ACTIVE_STATE, "BASELINE_ROW_DIGEST_INVALID", dayRef(d.programDayId())));
      }
    }
    Map<UUID, PlannerTaskRow> legacyTasks = new HashMap<>();
    for (PlannerTaskRow t : page.tasks()) {
      legacyTasks.put(t.taskId(), t);
      if (!BaselineRowStates.digestMatches(user, t)) {
        out.add(finding(Check.ACTIVE_STATE, "BASELINE_ROW_DIGEST_INVALID", taskRef(t.taskId())));
      }
    }
    Map<UUID, ProgramDayMirror> springDays = new HashMap<>();
    for (ProgramDayMirror m : mirrorDays) {
      springDays.put(m.legacyDayId(), m);
      PlannerDayRow legacy = legacyDays.get(m.legacyDayId());
      if (legacy == null) {
        out.add(finding(Check.ACTIVE_STATE, "MIRROR_ROW_EXTRA", dayRef(m.legacyDayId())));
        continue;
      }
      if (!m.rowSha256().equals(legacy.rowSha256())) {
        out.add(finding(Check.ACTIVE_STATE, "ROW_SHA256_MISMATCH", dayRef(m.legacyDayId())));
      }
      if (!dayRowState(user, m).rowSha256().equals(m.rowSha256())) {
        out.add(finding(Check.ACTIVE_STATE, "MIRROR_ROW_STATE_MISMATCH", dayRef(m.legacyDayId())));
      }
      if (!rawMatches(m.note(), m.noteDigest()) || !rawMatches(m.editNote(), m.editNoteDigest())) {
        out.add(finding(Check.ACTIVE_STATE, "MIRROR_TEXT_DIGEST_MISMATCH", dayRef(m.legacyDayId())));
      }
    }
    for (UUID id : legacyDays.keySet()) {
      if (!springDays.containsKey(id)) {
        out.add(finding(Check.ACTIVE_STATE, "MIRROR_ROW_MISSING", dayRef(id)));
      }
    }
    Map<UUID, TaskMirror> springTasks = new HashMap<>();
    for (TaskMirror m : mirrorTasks) {
      springTasks.put(m.legacyTaskId(), m);
      PlannerTaskRow legacy = legacyTasks.get(m.legacyTaskId());
      if (legacy == null) {
        out.add(finding(Check.ACTIVE_STATE, "MIRROR_ROW_EXTRA", taskRef(m.legacyTaskId())));
        continue;
      }
      if (!m.rowSha256().equals(legacy.rowSha256())) {
        out.add(finding(Check.ACTIVE_STATE, "ROW_SHA256_MISMATCH", taskRef(m.legacyTaskId())));
      }
      if (!taskRowState(user, m).rowSha256().equals(m.rowSha256())) {
        out.add(finding(Check.ACTIVE_STATE, "MIRROR_ROW_STATE_MISMATCH", taskRef(m.legacyTaskId())));
      }
      if (!rawMatches(m.title(), m.titleDigest()) || !rawMatches(m.cancelNote(), m.cancelNoteDigest())) {
        out.add(finding(Check.ACTIVE_STATE, "MIRROR_TEXT_DIGEST_MISMATCH", taskRef(m.legacyTaskId())));
      }
    }
    for (UUID id : legacyTasks.keySet()) {
      if (!springTasks.containsKey(id)) {
        out.add(finding(Check.ACTIVE_STATE, "MIRROR_ROW_MISSING", taskRef(id)));
      }
    }
    return sorted(out);
  }

  /** The canonical row state of a mirror day (the same rule as a baseline row: free text as its digest). */
  public static ProgramDayRowState dayRowState(UUID userId, ProgramDayMirror m) {
    return new ProgramDayRowState(
        userId.toString(), m.legacyDayId().toString(), m.dayDateToken(), m.dayNumber(), m.phase(), m.isBuffer(), m.isExamDay(),
        m.isRestDay(), m.noteDigest(), m.editNoteDigest(), m.editedAt(), m.closedAt(), m.createdAt(), m.updatedAt());
  }

  /** The canonical row state of a mirror task. */
  public static TaskRowState taskRowState(UUID userId, TaskMirror m) {
    return new TaskRowState(
        userId.toString(), m.legacyTaskId().toString(), m.legacyDayId().toString(), m.subjectKey(), m.topicKey(), m.topicKeyOversize(),
        m.type(), m.titleDigest(), m.targetQuestions(), m.status(), m.carriedFromTaskId() == null ? null : m.carriedFromTaskId().toString(),
        m.carryCount(), m.sortOrder(), m.completedAt(), m.cancelNoteDigest(), m.createdAt(), m.updatedAt());
  }

  private static boolean rawMatches(String raw, TextDigest digest) {
    return raw == null || (digest != null && PlannerRowDigest.textDigest(raw).equals(digest));
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Check 2 — T11 carryover ledger

  /** The ledger and its findings: the legacy and Spring ledgers must be set-equal, kind included. */
  public record LedgerOutcome(CarryLedger.Ledger legacy, List<Finding> findings, LedgerInfo info) {}

  public static LedgerOutcome ledger(LearnerPlannerBaseline page, Collection<ProgramDayMirror> mirrorDays, Collection<TaskMirror> mirrorTasks, LocalDate asOf) {
    List<CarryLedger.LedgerDay> ld = new ArrayList<>();
    page.days().forEach(d -> ld.add(new CarryLedger.LedgerDay(d.programDayId().toString(), date(d.dayDate()), d.isRestDay())));
    List<CarryLedger.LedgerTask> lt = new ArrayList<>();
    page.tasks().forEach(t -> lt.add(new CarryLedger.LedgerTask(
        t.taskId().toString(), t.programDayId().toString(), t.status(), t.carriedFromTaskId() == null ? null : t.carriedFromTaskId().toString(), t.carryCount())));
    List<CarryLedger.LedgerDay> sd = new ArrayList<>();
    mirrorDays.forEach(d -> sd.add(new CarryLedger.LedgerDay(d.legacyDayId().toString(), d.dayDate(), d.isRestDay())));
    List<CarryLedger.LedgerTask> st = new ArrayList<>();
    mirrorTasks.forEach(t -> st.add(new CarryLedger.LedgerTask(
        t.legacyTaskId().toString(), t.legacyDayId().toString(), t.status(), t.carriedFromTaskId() == null ? null : t.carriedFromTaskId().toString(), t.carryCount())));
    CarryLedger.Ledger legacy = CarryLedger.compute(ld, lt, asOf);
    CarryLedger.Ledger spring = CarryLedger.compute(sd, st, asOf);

    List<Finding> out = new ArrayList<>();
    diff(legacy.carriedOut(), spring.carriedOut(), "LEDGER_CARRIED_OUT", "task:", out);
    diff(legacy.blocked(), spring.blocked(), "LEDGER_BLOCKED", "task:", out);
    SortedSet<String> legacyLinks = new TreeSet<>();
    legacy.links().forEach(l -> legacyLinks.add(linkRef(l)));
    SortedSet<String> springLinks = new TreeSet<>();
    spring.links().forEach(l -> springLinks.add(linkRef(l)));
    diff(legacyLinks, springLinks, "LEDGER_LINK", "", out);

    Map<String, Integer> anomalies = new LinkedHashMap<>();
    legacy.anomalyCounts().forEach((k, v) -> anomalies.put(k.name(), v));
    LedgerInfo info = new LedgerInfo(
        legacy.carriedOut().size(),
        legacy.linksOfKind(CarryLedger.LinkKind.CARRYOVER).size(),
        legacy.linksOfKind(CarryLedger.LinkKind.REST_DAY).size(),
        legacy.blocked().size(),
        legacy.blockedDateUnknown().size(),
        legacy.restDayResets(),
        anomalies);
    return new LedgerOutcome(legacy, sorted(out), info);
  }

  private static String linkRef(CarryLedger.Link l) {
    return "link:" + l.parentId() + ">" + l.childId() + ":" + l.kind().name();
  }

  private static void diff(SortedSet<String> legacy, SortedSet<String> spring, String code, String prefix, List<Finding> out) {
    for (String id : legacy) {
      if (!spring.contains(id)) {
        out.add(finding(Check.LEDGER, code + "_MISSING_IN_SPRING", prefix + id));
      }
    }
    for (String id : spring) {
      if (!legacy.contains(id)) {
        out.add(finding(Check.LEDGER, code + "_EXTRA_IN_SPRING", prefix + id));
      }
    }
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Check 3 — sealed history (T7)

  /** The sealed-history findings and counts. */
  public record SealedOutcome(List<Finding> findings, SealedInfo info) {}

  /**
   * Check 3: one record per legacy sealed day with an equal {@code closed_at_token}, none for a day that is not sealed
   * (or not a legacy day of this learner); for a sealed day with zero post-seal rows the record's {@code task_count} and
   * {@code task_set_sha256} also equal the legacy day's current task set (the T7 seal point). Post-seal counts are
   * reported, never drift.
   *
   * @param postSealCounts the number of post-seal rows per legacy day id (absent = 0)
   */
  public static SealedOutcome sealedHistory(LearnerPlannerBaseline page, Collection<SealedDayRecord> records, Map<UUID, Integer> postSealCounts) {
    Map<UUID, SealedDayRecord> byDay = new HashMap<>();
    for (SealedDayRecord r : records) {
      byDay.put(r.legacyDayId(), r);
    }
    Map<UUID, List<String>> taskShas = new HashMap<>();
    for (PlannerTaskRow t : page.tasks()) {
      taskShas.computeIfAbsent(t.programDayId(), k -> new ArrayList<>()).add(t.rowSha256());
    }
    List<Finding> out = new ArrayList<>();
    int legacySealed = 0;
    int postSeal = 0;
    int daysWithPostSeal = 0;
    java.util.Set<UUID> sealedLegacyDays = new java.util.HashSet<>();
    for (PlannerDayRow d : page.days()) {
      if (!d.sealed()) {
        continue;
      }
      legacySealed++;
      sealedLegacyDays.add(d.programDayId());
      int changes = postSealCounts.getOrDefault(d.programDayId(), 0);
      postSeal += changes;
      if (changes > 0) {
        daysWithPostSeal++;
      }
      SealedDayRecord r = byDay.get(d.programDayId());
      if (r == null) {
        out.add(finding(Check.SEALED_HISTORY, "SEALED_RECORD_MISSING", dayRef(d.programDayId())));
        continue;
      }
      if (!r.closedAtToken().equals(d.closedAt())) {
        out.add(finding(Check.SEALED_HISTORY, "SEALED_CLOSED_AT_MISMATCH", dayRef(d.programDayId())));
      }
      if (changes == 0) {
        List<String> shas = taskShas.getOrDefault(d.programDayId(), List.of());
        if (r.taskCount() != shas.size() || !r.taskSetSha256().equals(PlannerRowDigest.taskSetSha256(shas))) {
          out.add(finding(Check.SEALED_HISTORY, "SEALED_TASK_SET_MISMATCH", dayRef(d.programDayId())));
        }
      }
    }
    for (SealedDayRecord r : records) {
      if (!sealedLegacyDays.contains(r.legacyDayId())) {
        out.add(finding(Check.SEALED_HISTORY, "SEALED_RECORD_FOR_UNSEALED_DAY", dayRef(r.legacyDayId())));
      }
    }
    return new SealedOutcome(sorted(out), new SealedInfo(legacySealed, records.size(), postSeal, daysWithPostSeal));
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Check 4 — program output

  /** The function-level check: {@code ProgramSliceV1} against every corpus case (a mismatch names its start date). */
  public static List<Finding> programSlice(ProgramSliceV1 program, ProgramSliceCorpus corpus) {
    List<Finding> out = new ArrayList<>();
    if (!ProgramSliceV1.RESOURCE_SHA256.equals(corpus.programSha256())) {
      out.add(finding(Check.PROGRAM_OUTPUT, "PROGRAM_RESOURCE_SHA256_MISMATCH", "program:" + corpus.programSha256()));
    }
    for (ProgramSliceCorpus.Case c : corpus.cases()) {
      List<Integer> actual = program.slice(c.startDate()).stream().map(ProgramSliceV1.ProgramDay::dayNumber).toList();
      if (!actual.equals(c.dayNumbers()) || actual.size() != c.count()) {
        out.add(finding(Check.PROGRAM_OUTPUT, "PROGRAM_SLICE_MISMATCH", "startDate:" + c.startDate()));
      }
    }
    return sorted(out);
  }

  /**
   * The per-learner program classification (informational): a legacy day whose date is not a canonical program date, or
   * whose number / phase / flags differ, or a canonical task of a legacy day with no legacy task, makes {@code
   * IMPORTED_OR_OTHER}; else a non-carried task matching no canonical task of its day makes {@code APPENDED}; else a
   * carried task makes {@code CARRIED}; else {@code MATCHES_CANONICAL}. A learner with no day is {@code
   * IMPORTED_OR_OTHER}. Tasks match on (sort order, type, topic key, title, target); the subject is not compared (the
   * canonical program names a subject, the legacy row stores a subject key).
   */
  public static ProgramClass programClass(LearnerPlannerBaseline page, ProgramSliceV1 program) {
    if (page.days().isEmpty()) {
      return ProgramClass.IMPORTED_OR_OTHER;
    }
    Map<String, ProgramSliceV1.ProgramDay> canonical = new HashMap<>();
    program.days().forEach(d -> canonical.put(d.date().toString(), d));
    Map<UUID, List<PlannerTaskRow>> tasksByDay = new HashMap<>();
    page.tasks().forEach(t -> tasksByDay.computeIfAbsent(t.programDayId(), k -> new ArrayList<>()).add(t));
    boolean other = false;
    boolean appended = false;
    boolean carried = false;
    java.util.Set<UUID> dayIds = new java.util.HashSet<>();
    for (PlannerDayRow d : page.days()) {
      dayIds.add(d.programDayId());
      ProgramSliceV1.ProgramDay c = canonical.get(d.dayDate());
      if (c == null || c.dayNumber() != d.dayNumber() || !c.phase().equals(d.phase()) || c.isBuffer() != d.isBuffer() || c.isExamDay() != d.isExamDay()) {
        other = true;
        continue;
      }
      List<String> remaining = new ArrayList<>();
      c.tasks().forEach(t -> remaining.add(taskKey(t.sortOrder(), t.type(), t.topicKey(), t.title(), t.targetQuestions())));
      for (PlannerTaskRow t : tasksByDay.getOrDefault(d.programDayId(), List.of())) {
        if (t.carriedFromTaskId() != null) {
          carried = true;
          continue;
        }
        if (!remaining.remove(taskKey(t.sortOrder(), t.type(), t.topicKey(), t.title(), t.targetQuestions()))) {
          appended = true;
        }
      }
      if (!remaining.isEmpty()) {
        other = true;
      }
    }
    for (PlannerTaskRow t : page.tasks()) {
      if (!dayIds.contains(t.programDayId())) {
        other = true;
      }
    }
    return other ? ProgramClass.IMPORTED_OR_OTHER : appended ? ProgramClass.APPENDED : carried ? ProgramClass.CARRIED : ProgramClass.MATCHES_CANONICAL;
  }

  private static String taskKey(int sortOrder, String type, String topicKey, String title, Integer target) {
    return PlannerRowDigest.canonicalJson(java.util.Arrays.asList(sortOrder, type, topicKey, title, target));
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Check 5 — decision replay

  /** The replay findings and counts. */
  public record ReplayOutcome(List<Finding> findings, ReplayInfo info) {}

  /**
   * Check 5: every recorded input re-decided by W8-D's ports must give the legacy post-state the fact carries.
   *
   * <ul>
   *   <li>{@code carryInput} (only on a {@code carryover} fact): {@code decideTaskCarry(bekliyor, type, carryCountBefore,
   *       targetQuestionsBefore, completedQuestions)} is {@code carry}; the fact's status is {@code devredildi} with the
   *       count and target unchanged (and equal to the previous fact of the task, when there is one, whose status was
   *       {@code bekliyor}); every {@code carryover} child of the same write ({@code correlationId}) carries the decided
   *       target and count + 1;</li>
   *   <li>{@code reconcileInput} (only on a {@code reconciled} fact): the task is a {@code soru_cozumu} with a target, and
   *       the post status is {@code tamamlandi} with a completion time iff {@code progressTotal >= target}, else {@code
   *       bekliyor} with none; with a previous fact of the task, {@code LegacyReconcileDecision} from its status writes and
   *       yields the post status;</li>
   *   <li>a {@code reconciled} fact without input, a {@code carryover} fact that is neither a source with input nor a
   *       child, or an input on any other cause, is drift.</li>
   * </ul>
   * Only facts at or below {@code pagePosition} are replayed (the compared state).
   */
  public static ReplayOutcome decisionReplay(List<RecordedTaskFact> facts, long pagePosition) {
    List<RecordedTaskFact> ordered = new ArrayList<>(facts);
    ordered.removeIf(f -> f.streamPosition() > pagePosition);
    ordered.sort(java.util.Comparator.comparingLong(RecordedTaskFact::streamPosition));
    Map<UUID, RecordedTaskFact> previous = new HashMap<>();
    List<Finding> out = new ArrayList<>();
    int carry = 0;
    int reconcile = 0;
    for (RecordedTaskFact f : ordered) {
      RecordedTaskFact prior = previous.get(f.taskId());
      String ref = taskRef(f.taskId()) + "@" + f.streamPosition();
      boolean carryCause = "carryover".equals(f.cause());
      boolean reconcileCause = "reconciled".equals(f.cause());
      if (f.carryInput() != null && !carryCause || f.progressTotal() != null && !reconcileCause) {
        out.add(finding(Check.DECISION_REPLAY, "REPLAY_INPUT_ON_WRONG_CAUSE", ref));
      } else if (reconcileCause && f.progressTotal() == null) {
        out.add(finding(Check.DECISION_REPLAY, "REPLAY_INPUT_MISSING", ref));
      } else if (carryCause && f.carryInput() == null) {
        if (f.carriedFromTaskId() == null) {
          out.add(finding(Check.DECISION_REPLAY, "REPLAY_INPUT_MISSING", ref));
        }
      } else if (f.carryInput() != null) {
        carry++;
        if (!replayCarry(f, prior, ordered)) {
          out.add(finding(Check.DECISION_REPLAY, "REPLAY_CARRY_MISMATCH", ref));
        }
      } else if (f.progressTotal() != null) {
        reconcile++;
        if (!replayReconcile(f, prior)) {
          out.add(finding(Check.DECISION_REPLAY, "REPLAY_RECONCILE_MISMATCH", ref));
        }
      }
      previous.put(f.taskId(), f);
    }
    return new ReplayOutcome(sorted(out), new ReplayInfo(ordered.size(), carry, reconcile));
  }

  private static boolean replayCarry(RecordedTaskFact f, RecordedTaskFact prior, List<RecordedTaskFact> all) {
    PlannerRecordedFactPort.CarryInput in = f.carryInput();
    LegacyCarryDecision.CarryDecision d = LegacyCarryDecision.decide(
        LegacyCarryDecision.STATUS_BEKLIYOR, f.type(), in.carryCountBefore(), in.targetQuestionsBefore(), in.completedQuestions());
    if (!(d instanceof LegacyCarryDecision.Carry decided)) {
      return false;
    }
    if (!LegacyCarryDecision.STATUS_DEVREDILDI.equals(f.status()) || f.carryCount() != in.carryCountBefore()
        || !Objects.equals(f.targetQuestions(), in.targetQuestionsBefore())) {
      return false;
    }
    if (prior != null && (!LegacyCarryDecision.STATUS_BEKLIYOR.equals(prior.status()) || prior.carryCount() != in.carryCountBefore()
        || !Objects.equals(prior.targetQuestions(), in.targetQuestionsBefore()))) {
      return false;
    }
    for (RecordedTaskFact child : all) {
      if ("carryover".equals(child.cause()) && f.taskId().equals(child.carriedFromTaskId()) && f.correlationId().equals(child.correlationId())) {
        if (!Objects.equals(child.targetQuestions(), decided.targetQuestions()) || child.carryCount() != in.carryCountBefore() + 1) {
          return false;
        }
      }
    }
    return true;
  }

  private static boolean replayReconcile(RecordedTaskFact f, RecordedTaskFact prior) {
    if (!LegacyCarryDecision.TYPE_SORU_COZUMU.equals(f.type()) || f.targetQuestions() == null) {
      return false;
    }
    boolean complete = f.progressTotal() >= f.targetQuestions();
    String expected = complete ? LegacyCarryDecision.STATUS_TAMAMLANDI : LegacyCarryDecision.STATUS_BEKLIYOR;
    if (!expected.equals(f.status()) || complete != (f.completedAt() != null)) {
      return false;
    }
    if (prior != null) {
      LegacyReconcileDecision.Outcome o = LegacyReconcileDecision.decide(f.type(), f.targetQuestions(), prior.status(), f.progressTotal());
      return o.writes() && LegacyReconcileDecision.statusAfter(o, prior.status()).equals(f.status());
    }
    return true;
  }

  // -------------------------------------------------------------------------------------------------------------------

  static Finding finding(Check check, String code, String ref) {
    return new Finding(check, code, ref);
  }

  static String dayRef(UUID id) {
    return "day:" + id;
  }

  static String taskRef(UUID id) {
    return "task:" + id;
  }

  private static List<Finding> sorted(List<Finding> findings) {
    return List.copyOf(new TreeSet<>(findings));
  }

  private static LocalDate date(String token) {
    return PlannerLegacyValues.UNREPRESENTABLE.equals(token) ? null : LocalDate.parse(token);
  }
}
