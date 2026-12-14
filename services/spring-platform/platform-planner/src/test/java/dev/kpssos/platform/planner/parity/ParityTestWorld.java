package dev.kpssos.platform.planner.parity;

import dev.kpssos.platform.planner.domain.digest.BaselineRowStates;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import dev.kpssos.platform.planner.parity.PlannerRecordedFactPort.RecordedTaskFact;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerBaselinePage;
import dev.kpssos.platform.planner.port.PlannerBaselinePort;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import dev.kpssos.platform.planner.port.TextDigest;
import dev.kpssos.platform.planner.store.PlannerBackfillStore;
import dev.kpssos.platform.planner.store.PlannerMirrorStore;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.ProgramDayMirror;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.TaskMirror;
import dev.kpssos.platform.planner.store.PlannerOrigin;
import dev.kpssos.platform.planner.store.PlannerParityStore;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore;
import dev.kpssos.platform.planner.store.PlannerWatermark;
import dev.kpssos.platform.planner.store.SealedDayStore;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.UUID;

/**
 * W8-K test world: in-memory fakes of every port and store the reconciler reads, plus builders of synthetic legacy rows
 * carrying the producer's {@code rowSha256} (W8-D {@link BaselineRowStates}) and their caught-up Spring copies. Synthetic
 * identifiers and values only.
 */
final class ParityTestWorld {

  static final Instant T0 = Instant.parse("2026-07-20T00:00:00Z");
  static final String TS = "2026-07-15T06:00:00.000001Z";
  static final String SEAL_TS = "2026-07-16T21:00:00.000000Z";
  static final String PLACEHOLDER = "0".repeat(64);
  static final String CONSUMER = "planner-shadow-w8k";
  static final String RUN_KEY = "w8k-run";
  static final UUID PREPARATION = id("preparation");

  final TreeMap<String, LearnerPlannerBaseline> legacy = new TreeMap<>();
  final Map<UUID, List<ProgramDayMirror>> mirrorDays = new HashMap<>();
  final Map<UUID, List<TaskMirror>> mirrorTasks = new HashMap<>();
  final Map<UUID, List<SealedDayStore.SealedDayRecord>> sealed = new HashMap<>();
  final Map<UUID, List<SealedDayStore.PostSealChange>> postSeal = new HashMap<>();
  final Map<UUID, PlannerShadowCursorStore.CursorRow> cursors = new HashMap<>();
  final Map<UUID, PlannerBackfillStore.CheckpointRow> checkpoints = new HashMap<>();
  final Map<UUID, List<RecordedTaskFact>> facts = new HashMap<>();
  final List<PlannerParityStore.IncidentRow> incidents = new ArrayList<>();
  final List<PlannerParityStore.ParityReport> recorded = new ArrayList<>();
  int pagesFetched;

  static UUID id(String name) {
    return UUID.nameUUIDFromBytes(("w8k:" + name).getBytes(StandardCharsets.UTF_8));
  }

  static TextDigest digest(String raw) {
    return raw == null ? null : PlannerRowDigest.textDigest(raw);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Legacy rows

  static PlannerDayRow day(UUID user, UUID dayId, String date, int number, boolean rest, String closedAt) {
    PlannerDayRow draft = new PlannerDayRow(dayId, date, number, "temel", false, false, rest, null, null, null, null, null, closedAt, TS, TS, PLACEHOLDER);
    return withSha(draft, BaselineRowStates.of(user, draft).rowSha256());
  }

  static PlannerDayRow withSha(PlannerDayRow d, String sha) {
    return new PlannerDayRow(d.programDayId(), d.dayDate(), d.dayNumber(), d.phase(), d.isBuffer(), d.isExamDay(), d.isRestDay(), d.note(),
        d.noteDigest(), d.editNote(), d.editNoteDigest(), d.editedAt(), d.closedAt(), d.createdAt(), d.updatedAt(), sha);
  }

  static PlannerTaskRow task(UUID user, UUID taskId, UUID dayId, String type, Integer target, String status, UUID carriedFrom, int carryCount, int sortOrder) {
    String completedAt = "tamamlandi".equals(status) ? "2026-07-16T10:00:00.000000Z" : null;
    PlannerTaskRow draft = new PlannerTaskRow(taskId, dayId, "matematik", "temel-kavramlar", null, type, "Gorev " + sortOrder, digest("Gorev " + sortOrder),
        target, status, carriedFrom, carryCount, sortOrder, completedAt, null, null, TS, TS, PLACEHOLDER);
    return withSha(user, draft);
  }

  static PlannerTaskRow withSha(UUID user, PlannerTaskRow t) {
    PlannerTaskRow draft = new PlannerTaskRow(t.taskId(), t.programDayId(), t.subjectKey(), t.topicKey(), t.topicKeyOversize(), t.type(), t.title(),
        t.titleDigest(), t.targetQuestions(), t.status(), t.carriedFromTaskId(), t.carryCount(), t.sortOrder(), t.completedAt(), t.cancelNote(),
        t.cancelNoteDigest(), t.createdAt(), t.updatedAt(), PLACEHOLDER);
    return new PlannerTaskRow(t.taskId(), t.programDayId(), t.subjectKey(), t.topicKey(), t.topicKeyOversize(), t.type(), t.title(),
        t.titleDigest(), t.targetQuestions(), t.status(), t.carriedFromTaskId(), t.carryCount(), t.sortOrder(), t.completedAt(), t.cancelNote(),
        t.cancelNoteDigest(), t.createdAt(), t.updatedAt(), BaselineRowStates.of(user, draft).rowSha256());
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Spring copies

  static ProgramDayMirror mirrorOf(UUID user, PlannerDayRow d, long sourcePosition) {
    LocalDate date = PlannerLegacyValues.UNREPRESENTABLE.equals(d.dayDate()) ? null : LocalDate.parse(d.dayDate());
    return new ProgramDayMirror(d.programDayId(), user, PREPARATION, d.dayDate(), date, d.dayNumber(), d.phase(), d.isBuffer(), d.isExamDay(),
        d.isRestDay(), d.note(), d.noteDigest(), d.editNote(), d.editNoteDigest(), d.editedAt(), d.closedAt(), d.createdAt(), d.updatedAt(),
        d.rowSha256(), sourcePosition, PlannerOrigin.MIGRATION_BASELINE, T0);
  }

  static TaskMirror mirrorOf(UUID user, PlannerTaskRow t, long sourcePosition) {
    return new TaskMirror(t.taskId(), user, PREPARATION, t.programDayId(), t.subjectKey(), t.topicKey(), t.topicKeyOversize(), null, t.type(),
        t.title(), t.titleDigest(), t.targetQuestions(), t.status(), t.carriedFromTaskId(), t.carryCount(), t.sortOrder(), t.completedAt(),
        t.createdAt(), t.updatedAt(), t.cancelNote(), t.cancelNoteDigest(), t.rowSha256(), sourcePosition, PlannerOrigin.MIGRATION_BASELINE, T0);
  }

  /** The same mirror task with another status (the stored {@code row_sha256} kept: a superuser byte change). */
  static TaskMirror withStatusKeepingSha(TaskMirror m, String status) {
    return new TaskMirror(m.legacyTaskId(), m.userId(), m.preparationId(), m.legacyDayId(), m.subjectKey(), m.topicKey(), m.topicKeyOversize(),
        m.curriculumTopicId(), m.type(), m.title(), m.titleDigest(), m.targetQuestions(), status, m.carriedFromTaskId(), m.carryCount(),
        m.sortOrder(), m.completedAt(), m.createdAt(), m.updatedAt(), m.cancelNote(), m.cancelNoteDigest(), m.rowSha256(), m.sourcePosition(),
        m.origin(), m.migratedAt());
  }

  static SealedDayStore.SealedDayRecord sealedRecordOf(UUID user, PlannerDayRow d, List<PlannerTaskRow> dayTasks, long position) {
    List<String> shas = dayTasks.stream().map(PlannerTaskRow::rowSha256).toList();
    return new SealedDayStore.SealedDayRecord(id("sealed:" + d.programDayId()), d.programDayId(), user, PREPARATION, d.dayDate(), d.closedAt(),
        SealedDayStore.SealOrigin.MIGRATION_BASELINE, d.rowSha256(), PlannerRowDigest.taskSetSha256(shas), shas.size(), position, T0, T0);
  }

  /**
   * Adds a learner whose Spring side is caught up: every legacy row mirrored (at {@code sourcePosition} older than the
   * page), a sealed record per sealed day at its current task set, and a cursor at the page position.
   */
  void addCaughtUp(LearnerPlannerBaseline b, long mirrorSourcePosition) {
    legacy.put(b.userId().toString(), b);
    UUID u = b.userId();
    mirrorDays.put(u, new ArrayList<>(b.days().stream().map(d -> mirrorOf(u, d, mirrorSourcePosition)).toList()));
    mirrorTasks.put(u, new ArrayList<>(b.tasks().stream().map(t -> mirrorOf(u, t, mirrorSourcePosition)).toList()));
    List<SealedDayStore.SealedDayRecord> records = new ArrayList<>();
    for (PlannerDayRow d : b.days()) {
      if (d.sealed()) {
        records.add(sealedRecordOf(u, d, b.tasks().stream().filter(t -> t.programDayId().equals(d.programDayId())).toList(), mirrorSourcePosition));
      }
    }
    sealed.put(u, records);
    cursor(u, b.plannerFactStreamPosition(), PlannerShadowCursorStore.CursorStatus.OPEN);
  }

  void addRejected(LearnerPlannerBaseline b, PlannerBackfillStore.RejectionReason reason) {
    legacy.put(b.userId().toString(), b);
    checkpoints.put(b.userId(), new PlannerBackfillStore.CheckpointRow(RUN_KEY, b.userId(), PlannerBackfillStore.CheckpointStatus.REJECTED, reason,
        new PlannerWatermark(b.plannerStreamPosition(), b.plannerFactStreamPosition()), T0, T0, null));
  }

  void cursor(UUID user, long applied, PlannerShadowCursorStore.CursorStatus status) {
    UUID halted = status == PlannerShadowCursorStore.CursorStatus.HALTED ? id("incident:" + user) : null;
    cursors.put(user, new PlannerShadowCursorStore.CursorRow(CONSUMER, user, RUN_KEY, Math.min(applied, 0), applied, null, status,
        status == PlannerShadowCursorStore.CursorStatus.HOLDING ? T0 : null, 0, halted, applied, 0));
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Fakes

  PlannerBaselinePort baseline() {
    return (after, limit) -> {
      pagesFetched++;
      List<LearnerPlannerBaseline> page = new ArrayList<>();
      for (Map.Entry<String, LearnerPlannerBaseline> e : (after == null ? legacy : legacy.tailMap(after.toString(), false)).entrySet()) {
        if (page.size() == limit) {
          break;
        }
        page.add(e.getValue());
      }
      boolean more = !page.isEmpty() && legacy.higherKey(page.get(page.size() - 1).userId().toString()) != null;
      return new PlannerBaselinePage(after, page, more ? page.get(page.size() - 1).userId() : null);
    };
  }

  PlannerMirrorStore mirrors() {
    return new PlannerMirrorStore() {
      @Override
      public boolean upsertDay(ProgramDayMirror day, Instant now) {
        throw new UnsupportedOperationException("the reconciliation never writes a mirror");
      }

      @Override
      public boolean upsertTask(TaskMirror task, Instant now) {
        throw new UnsupportedOperationException("the reconciliation never writes a mirror");
      }

      @Override
      public Optional<ProgramDayMirror> findDay(UUID legacyDayId) {
        return mirrorDays.values().stream().flatMap(List::stream).filter(d -> d.legacyDayId().equals(legacyDayId)).findFirst();
      }

      @Override
      public Optional<TaskMirror> findTask(UUID legacyTaskId) {
        return mirrorTasks.values().stream().flatMap(List::stream).filter(t -> t.legacyTaskId().equals(legacyTaskId)).findFirst();
      }

      @Override
      public List<ProgramDayMirror> daysOf(UUID userId) {
        return List.copyOf(mirrorDays.getOrDefault(userId, List.of()));
      }

      @Override
      public List<TaskMirror> tasksOf(UUID userId) {
        return List.copyOf(mirrorTasks.getOrDefault(userId, List.of()));
      }

      @Override
      public List<TaskMirror> tasksOfDay(UUID legacyDayId) {
        return mirrorTasks.values().stream().flatMap(List::stream).filter(t -> t.legacyDayId().equals(legacyDayId)).toList();
      }

      @Override
      public UUID recordUnmapped(Unmapped unmapped, Instant now) {
        throw new UnsupportedOperationException();
      }

      @Override
      public List<Unmapped> unmappedOf(String runKey) {
        return List.of();
      }
    };
  }

  SealedDayStore sealedDays() {
    return new SealedDayStore() {
      @Override
      public boolean recordIfAbsent(SealedDayRecord record) {
        throw new UnsupportedOperationException("the reconciliation never writes a sealed record");
      }

      @Override
      public Optional<SealedDayRecord> find(UUID legacyDayId) {
        return sealed.values().stream().flatMap(List::stream).filter(r -> r.legacyDayId().equals(legacyDayId)).findFirst();
      }

      @Override
      public List<SealedDayRecord> sealedOf(UUID userId) {
        return List.copyOf(sealed.getOrDefault(userId, List.of()));
      }

      @Override
      public boolean appendPostSealChange(PostSealChange change) {
        throw new UnsupportedOperationException();
      }

      @Override
      public List<PostSealChange> postSealChangesOf(UUID legacyDayId) {
        return List.copyOf(postSeal.getOrDefault(legacyDayId, List.of()));
      }
    };
  }

  PlannerShadowCursorStore cursorStore() {
    return new PlannerShadowCursorStore() {
      @Override
      public CursorRow open(String consumerName, UUID userId) {
        throw new UnsupportedOperationException();
      }

      @Override
      public CursorRow claim(String consumerName, UUID userId) {
        throw new UnsupportedOperationException();
      }

      @Override
      public long recordApplied(String consumerName, UUID userId, AppliedFact fact) {
        throw new UnsupportedOperationException();
      }

      @Override
      public int recordHold(String consumerName, UUID userId) {
        throw new UnsupportedOperationException();
      }

      @Override
      public UUID recordIncident(String consumerName, UUID userId, Incident incident) {
        throw new UnsupportedOperationException();
      }

      @Override
      public Optional<CursorRow> find(String consumerName, UUID userId) {
        return CONSUMER.equals(consumerName) ? Optional.ofNullable(cursors.get(userId)) : Optional.empty();
      }
    };
  }

  PlannerBackfillStore backfillStore() {
    return new PlannerBackfillStore() {
      @Override
      public RunRow startOrResumeRun(String runKey, Instant now) {
        throw new UnsupportedOperationException();
      }

      @Override
      public RunRow completeRun(String runKey, int importedCount, int rejectedCount, Instant now) {
        throw new UnsupportedOperationException();
      }

      @Override
      public Optional<RunRow> run(String runKey) {
        return Optional.empty();
      }

      @Override
      public CheckpointRow beginLearner(String runKey, UUID userId, PlannerWatermark watermark, Instant now) {
        throw new UnsupportedOperationException();
      }

      @Override
      public CheckpointRow completeLearner(String runKey, UUID userId, Instant now) {
        throw new UnsupportedOperationException();
      }

      @Override
      public CheckpointRow rejectLearner(String runKey, UUID userId, RejectionReason reason, PlannerWatermark watermark, Instant now) {
        throw new UnsupportedOperationException();
      }

      @Override
      public Optional<CheckpointRow> checkpoint(String runKey, UUID userId) {
        CheckpointRow row = checkpoints.get(userId);
        return row != null && row.runKey().equals(runKey) ? Optional.of(row) : Optional.empty();
      }

      @Override
      public List<CheckpointRow> checkpointsOf(String runKey) {
        return checkpoints.values().stream().filter(c -> c.runKey().equals(runKey)).sorted(Comparator.comparing(c -> c.userId().toString())).toList();
      }

      @Override
      public Optional<CheckpointRow> latestCompleted(UUID userId) {
        CheckpointRow row = checkpoints.get(userId);
        return row != null && row.status() == CheckpointStatus.COMPLETED ? Optional.of(row) : Optional.empty();
      }
    };
  }

  PlannerParityStore parityStore() {
    return new PlannerParityStore() {
      @Override
      public UUID recordParityReport(ParityReport report) {
        recorded.add(report);
        return id("report:" + recorded.size());
      }

      @Override
      public List<ReportRow> reports() {
        List<ReportRow> rows = new ArrayList<>();
        for (int i = 0; i < recorded.size(); i++) {
          rows.add(new ReportRow(id("report:" + (i + 1)), recorded.get(i), T0));
        }
        return rows;
      }

      @Override
      public List<IncidentRow> incidentsOf(String consumerName) {
        return incidents.stream().filter(i -> i.consumerName().equals(consumerName)).toList();
      }

      @Override
      public long receiptCount(String consumerName, UUID userId) {
        return 0;
      }
    };
  }

  PlannerRecordedFactPort factPort() {
    return userId -> List.copyOf(facts.getOrDefault(userId, List.of()));
  }

  PlannerParityReconciler reconciler(LocalDate asOf, int lagRetries, List<java.time.Duration> sleeps, ProgramSliceCorpus corpus) {
    return new PlannerParityReconciler(
        baseline(), mirrors(), sealedDays(), cursorStore(), backfillStore(), parityStore(), factPort(),
        dev.kpssos.platform.planner.domain.program.ProgramSliceV1.load(), corpus,
        new PlannerParityReconciler.Options(CONSUMER, RUN_KEY, 2, asOf, lagRetries, java.time.Duration.ofMillis(5)), sleeps::add);
  }

  /** Simple ordered map helper for assertions. */
  static Map<String, Object> map(Object... kv) {
    Map<String, Object> m = new LinkedHashMap<>();
    for (int i = 0; i < kv.length; i += 2) {
      m.put((String) kv[i], kv[i + 1]);
    }
    return m;
  }
}
