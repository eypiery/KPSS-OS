package dev.kpssos.platform.planner.backfill;

import dev.kpssos.platform.planner.domain.digest.BaselineRowStates;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import dev.kpssos.platform.planner.persistence.PlannerStores;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerBaselinePage;
import dev.kpssos.platform.planner.port.PlannerBaselinePort;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerEligibility;
import dev.kpssos.platform.planner.port.PlannerEligibilityPort;
import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import dev.kpssos.platform.planner.port.PlannerPreparationPort;
import dev.kpssos.platform.planner.port.PlannerPreparationScope;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import dev.kpssos.platform.planner.port.PlannerTopicResolution;
import dev.kpssos.platform.planner.port.PlannerTopicResolutionPort;
import dev.kpssos.platform.planner.port.TextDigest;
import dev.kpssos.platform.planner.store.PlannerBackfillStore;
import dev.kpssos.platform.planner.store.PlannerBackfillStore.CheckpointRow;
import dev.kpssos.platform.planner.store.PlannerBackfillStore.CheckpointStatus;
import dev.kpssos.platform.planner.store.PlannerBackfillStore.RejectionReason;
import dev.kpssos.platform.planner.store.PlannerBackfillStore.RunStatus;
import dev.kpssos.platform.planner.store.PlannerMirrorStore;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.ProgramDayMirror;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.TaskMirror;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.Unmapped;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.UnmappedOutcome;
import dev.kpssos.platform.planner.store.PlannerOrigin;
import dev.kpssos.platform.planner.store.PlannerWatermark;
import dev.kpssos.platform.planner.store.SealedDayStore;
import dev.kpssos.platform.planner.store.SealedDayStore.ChangeCause;
import dev.kpssos.platform.planner.store.SealedDayStore.PostSealChange;
import dev.kpssos.platform.planner.store.SealedDayStore.SealOrigin;
import dev.kpssos.platform.planner.store.SealedDayStore.SealedDayRecord;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.transaction.support.TransactionOperations;

/**
 * W8-E — the Planner baseline backfill (WAVE8_EXECUTION_BRIEF §4 W8-E; §2 T2 / T3 / T6 / T7 / T8 / T9; D-W8-11).
 *
 * <p><b>Run.</b> Pages {@link PlannerBaselinePort} in ascending {@code user_id} keyset order (no OFFSET; each page's
 * cursor must be the one requested). Per learner, in this order:
 *
 * <ol>
 *   <li>a learner already {@code completed} or {@code rejected} under the run key is skipped (idempotent per run key);
 *   <li>{@link PlannerEligibilityPort}: {@code INELIGIBLE} → checkpoint {@code rejected INELIGIBLE}; {@code
 *       NOT_ESTABLISHED} → {@code rejected ELIGIBILITY_NOT_ESTABLISHED} (nothing imported, counted; D-W8-11);
 *   <li>T8 {@link PlannerPreparationPort}: {@code NoBaseline} → {@code rejected NO_BASELINE}; {@code IntegrityViolation}
 *       → {@code rejected INTEGRITY_VIOLATION};
 *   <li>an attributed learner's checkpoint is opened {@code in_progress} at the page's watermark {@code {plannerStream,
 *       plannerFactStream}} in its OWN committed statement, then the learner is imported in ONE transaction: every row
 *       of the page is re-digested with W8-D's {@link PlannerRowDigest} and must equal the served {@code rowSha256} (and
 *       every raw free text its served digest), else the import fails closed; T9 resolves each task topic key at the
 *       attributed curriculum pin (unresolved → NULL {@code curriculum_topic_id} plus a {@code planner_unmapped} row,
 *       the mirror row is still written); the mirrors are upserted ({@code MIGRATION_BASELINE}, {@code migrated_at}, {@code
 *       source_position} = the page's {@code plannerFactStream}); every sealed legacy day ({@code closed_at} non-null)
 *       gets its T7 record unless one exists, at the seal point = the baseline page ({@code task_set_sha256} over the
 *       sorted {@code row_sha256}s of the day's page tasks, via {@link PlannerRowDigest#taskSetSha256}); a re-baseline
 *       of a day whose T7 record ALREADY exists logs every row it changes (see <b>Re-baseline of a sealed day</b>); the
 *       checkpoint becomes {@code completed}.
 * </ol>
 *
 * <p>A failure mid-learner rolls back that learner's data, leaves its checkpoint {@code in_progress} (which also keeps
 * the shadow from opening its stream, V020 {@code PS001}) and propagates; learners committed earlier stay committed, and a
 * re-run with the same run key resumes the failing learner and completes the run. Any port failure other than a typed
 * answer propagates (fail closed). The backfill never deletes (legacy has no delete writer; the backfill role has no
 * DELETE), never emits and never touches the shadow cursor (the shadow opens it at the newest completed checkpoint).
 *
 * <p><b>Re-baseline of a sealed day (T7, C7, D-W8-A-14 / D-W8-A-15).</b> When a learner is imported again (a new run key
 * after a halt) and a day already has its T7 record from before this import, every baseline row of that day whose {@code
 * rowSha256} differs from the mirror row it replaces (the day row itself, each of its tasks, and a task new after the seal)
 * appends one {@code MIGRATION_BASELINE} {@code 'rebaselined'} post-seal row: {@code source_position} = the re-baseline
 * watermark (the page's {@code plannerFactStream}, shared by every row of one re-baseline), {@code row_sha256_before} =
 * the replaced mirror digest ({@code null} for a row new after the seal), {@code row_sha256_after} = the baseline digest. A
 * task whose stored mirror row sits on ANOTHER already-sealed day is logged on that day too (it left that day's task set).
 * So the sealed record stays untouched, the mirror follows legacy exactly, and W8-K check 3 sees the day as changed
 * after its seal instead of reporting a false DRIFT. A day first recorded by this very import gets no post-seal row (its
 * seal point is this page). A row whose digest is unchanged (e.g. only the raw text restored over a digest-only tail row)
 * is not a legacy change and logs nothing. A re-baseline that must log a change at watermark 0 (no fact position exists
 * to key it, V020 {@code CHECK source_position >= 1}) fails closed: the check runs before the first write, so nothing of
 * the learner is written (its mirror keeps the previously imported state, no change is overwritten unlogged or dropped),
 * and its checkpoint becomes {@code rejected INTEGRITY_VIOLATION} (counted, visible to W8-K as the rejection reason); the
 * run continues with the next learner, so one unkeyable learner never blocks the learners after it.
 *
 * <p><b>Never backwards.</b> A mirror row the shadow already moved past the page's watermark (a stored {@code
 * source_position} above it) is refused by the store ({@code PlannerStoreException.STALE_POSITION}): the learner's data
 * rolls back, its checkpoint stays {@code in_progress}, and a re-run reads a fresh page. A learner whose checkpoint is
 * still {@code in_progress} under ANOTHER run key is refused too ({@code PlannerStoreException.CONFLICT}) until that run
 * key is resumed, so no abandoned {@code in_progress} checkpoint is left behind to block the shadow (V020 {@code PS001}).
 *
 * <p><b>Idempotent.</b> Unchanged mirror rows are not written, an unchanged row logs no post-seal row and an existing
 * sealed record is never touched, so a re-run under a NEW run key over the same legacy state writes zero data rows (only its own run / checkpoint rows and its own
 * per-run quarantine rows); a re-run under a COMPLETED run key reads and writes nothing.
 *
 * <p>Time: {@code migrated_at} / {@code recorded_at} come from the injected {@link Clock}; no decision depends on it.
 */
public final class PlannerBackfill {

  private final PlannerBaselinePort baseline;
  private final PlannerEligibilityPort eligibility;
  private final PlannerPreparationPort preparations;
  private final PlannerTopicResolutionPort topics;
  private final PlannerMirrorStore mirrors;
  private final SealedDayStore sealedDays;
  private final PlannerBackfillStore checkpoints;
  private final TransactionOperations transactions;
  private final Clock clock;
  private final int pageSize;

  public PlannerBackfill(
      PlannerBaselinePort baseline,
      PlannerEligibilityPort eligibility,
      PlannerPreparationPort preparations,
      PlannerTopicResolutionPort topics,
      PlannerMirrorStore mirrors,
      SealedDayStore sealedDays,
      PlannerBackfillStore checkpoints,
      TransactionOperations transactions,
      Clock clock,
      int pageSize) {
    this.baseline = Objects.requireNonNull(baseline, "baseline");
    this.eligibility = Objects.requireNonNull(eligibility, "eligibility");
    this.preparations = Objects.requireNonNull(preparations, "preparations");
    this.topics = Objects.requireNonNull(topics, "topics");
    this.mirrors = Objects.requireNonNull(mirrors, "mirrors");
    this.sealedDays = Objects.requireNonNull(sealedDays, "sealedDays");
    this.checkpoints = Objects.requireNonNull(checkpoints, "checkpoints");
    this.transactions = Objects.requireNonNull(transactions, "transactions");
    this.clock = Objects.requireNonNull(clock, "clock");
    if (pageSize < 1 || pageSize > PlannerBaselinePage.MAX_LEARNERS) {
      throw new IllegalArgumentException("pageSize must be 1.." + PlannerBaselinePage.MAX_LEARNERS);
    }
    this.pageSize = pageSize;
  }

  /** The backfill over the stores of the BACKFILL pool ({@code kpss_planner_backfill}). */
  public static PlannerBackfill over(
      PlannerBaselinePort baseline,
      PlannerEligibilityPort eligibility,
      PlannerPreparationPort preparations,
      PlannerTopicResolutionPort topics,
      PlannerStores backfillStores,
      Clock clock,
      int pageSize) {
    Objects.requireNonNull(backfillStores, "backfillStores");
    return new PlannerBackfill(
        baseline, eligibility, preparations, topics, backfillStores.mirrors(), backfillStores.sealedDays(),
        backfillStores.backfill(), backfillStores.transactions(), clock, pageSize);
  }

  // ============================================================================================ run

  /** Runs (or resumes) the backfill under {@code runKey} over every learner of the baseline. */
  public PlannerBackfillSummary run(String runKey) {
    PlannerLegacyValues.requireToken(runKey, 200, "runKey");
    Tally tally = new Tally(runKey);
    Optional<PlannerBackfillStore.RunRow> existing = checkpoints.run(runKey);
    if (existing.isPresent() && existing.get().status() == RunStatus.COMPLETED) {
      tally.alreadyCompleted = true;
      return tally.summary();
    }
    checkpoints.startOrResumeRun(runKey, now());
    Map<String, PlannerTopicResolution> resolutions = new HashMap<>();
    UUID after = null;
    do {
      PlannerBaselinePage page = Objects.requireNonNull(baseline.fetchPage(after, pageSize), "baseline page");
      if (!Objects.equals(page.afterUserId(), after)) {
        throw new IllegalStateException("the baseline page answers a different keyset cursor than requested");
      }
      if (page.learners().size() > pageSize) {
        throw new IllegalStateException("the baseline page holds more learners than requested");
      }
      for (LearnerPlannerBaseline learner : page.learners()) {
        processLearner(runKey, learner, tally, resolutions);
      }
      after = page.nextAfterUserId();
    } while (after != null);
    int completed = 0;
    int rejected = 0;
    for (CheckpointRow row : checkpoints.checkpointsOf(runKey)) {
      if (row.status() == CheckpointStatus.COMPLETED) {
        completed++;
      } else if (row.status() == CheckpointStatus.REJECTED) {
        rejected++;
      } else {
        throw new IllegalStateException("a learner of the run is still in progress; the run is not complete");
      }
    }
    checkpoints.completeRun(runKey, completed, rejected, now());
    return tally.summary();
  }

  // ============================================================================================ one learner

  private void processLearner(String runKey, LearnerPlannerBaseline learner, Tally tally, Map<String, PlannerTopicResolution> resolutions) {
    UUID user = learner.userId();
    Optional<CheckpointRow> existing = checkpoints.checkpoint(runKey, user);
    if (existing.isPresent() && existing.get().status() != CheckpointStatus.IN_PROGRESS) {
      tally.skipped++;
      return;
    }
    PlannerWatermark watermark = new PlannerWatermark(learner.plannerStreamPosition(), learner.plannerFactStreamPosition());
    PlannerEligibility e = Objects.requireNonNull(eligibility.eligibilityOf(user), "eligibility");
    if (e != PlannerEligibility.ELIGIBLE) {
      reject(runKey, user,
          e == PlannerEligibility.INELIGIBLE ? RejectionReason.INELIGIBLE : RejectionReason.ELIGIBILITY_NOT_ESTABLISHED, watermark, tally);
      return;
    }
    PlannerPreparationScope scope = Objects.requireNonNull(preparations.scopeOf(user), "scope");
    switch (scope) {
      case PlannerPreparationScope.NoBaseline n -> reject(runKey, user, RejectionReason.NO_BASELINE, watermark, tally);
      case PlannerPreparationScope.IntegrityViolation v -> reject(runKey, user, RejectionReason.INTEGRITY_VIOLATION, watermark, tally);
      case PlannerPreparationScope.Attributed a -> {
        Instant begun = now();
        transactions.executeWithoutResult(s -> checkpoints.beginLearner(runKey, user, watermark, begun));
        LearnerOutcome outcome;
        try {
          outcome =
              transactions.execute(
                  s -> {
                    Instant now = now();
                    LearnerOutcome o = importLearner(runKey, learner, a, watermark, now, resolutions);
                    checkpoints.completeLearner(runKey, user, now);
                    return o;
                  });
        } catch (UnkeyedRebaselineException unkeyed) {
          // the import transaction rolled back before its first write; settle the open checkpoint as rejected
          reject(runKey, user, RejectionReason.INTEGRITY_VIOLATION, watermark, tally);
          return;
        }
        Objects.requireNonNull(outcome, "outcome");
        tally.imported++;
        tally.mirrorRowsWritten += outcome.mirrorRowsWritten;
        tally.sealedRecordsWritten += outcome.sealedRecordsWritten;
        tally.unmapped += outcome.unmapped;
      }
    }
  }

  private void reject(String runKey, UUID user, RejectionReason reason, PlannerWatermark watermark, Tally tally) {
    checkpoints.rejectLearner(runKey, user, reason, watermark, now());
    tally.rejected.merge(reason, 1, Integer::sum);
  }

  private record LearnerOutcome(int mirrorRowsWritten, int sealedRecordsWritten, int unmapped) {}

  private LearnerOutcome importLearner(
      String runKey,
      LearnerPlannerBaseline b,
      PlannerPreparationScope.Attributed scope,
      PlannerWatermark watermark,
      Instant now,
      Map<String, PlannerTopicResolution> resolutions) {
    UUID user = b.userId();
    long position = watermark.plannerFactStream();
    verifyIntegrity(b);

    // re-baseline of an already-sealed day: read the replaced mirror digests BEFORE the upserts overwrite them
    Set<UUID> sealedBefore = new HashSet<>();
    for (SealedDayRecord r : sealedDays.sealedOf(user)) {
      sealedBefore.add(r.legacyDayId());
    }
    List<PostSealChange> rebaselined = new ArrayList<>();
    if (!sealedBefore.isEmpty()) {
      for (PlannerDayRow d : b.days()) {
        if (sealedBefore.contains(d.programDayId())) {
          String before = mirrors.findDay(d.programDayId()).map(ProgramDayMirror::rowSha256).orElse(null);
          if (!d.rowSha256().equals(before)) {
            rebaselined.add(rebaselined(d.programDayId(), null, before, d.rowSha256(), position, now));
          }
        }
      }
      for (PlannerTaskRow t : b.tasks()) {
        Optional<TaskMirror> stored = mirrors.findTask(t.taskId());
        String before = stored.map(TaskMirror::rowSha256).orElse(null);
        if (t.rowSha256().equals(before)) {
          continue;
        }
        if (sealedBefore.contains(t.programDayId())) {
          rebaselined.add(rebaselined(t.programDayId(), t.taskId(), before, t.rowSha256(), position, now));
        }
        UUID storedDay = stored.map(TaskMirror::legacyDayId).orElse(null);
        if (storedDay != null && !storedDay.equals(t.programDayId()) && sealedBefore.contains(storedDay)) {
          // the task left an already-sealed day: that day's task set changed after its seal too
          rebaselined.add(rebaselined(storedDay, t.taskId(), before, t.rowSha256(), position, now));
        }
      }
    }

    // tasks (T9 resolution at the attributed pin; an unresolved key is quarantined, never guessed or dropped)
    int written = 0;
    List<Unmapped> unmapped = new ArrayList<>();
    for (PlannerTaskRow t : b.tasks()) {
      UUID topicId = null;
      if (t.topicKey() != null) {
        PlannerTopicResolution r = resolve(scope.curriculumVersionId(), t.subjectKey(), t.topicKey(), resolutions);
        if (r.outcome().resolved()) {
          topicId = r.curriculumTopicId();
        } else {
          unmapped.add(new Unmapped(runKey, user, t.taskId(), PlannerRowDigest.sha256Hex(PlannerRowDigest.utf8(t.topicKey())),
              UnmappedOutcome.valueOf(r.outcome().name())));
        }
      } else if (t.topicKeyOversize() != null) {
        // a key longer than 128 code points is served only as its digest: no raw key to resolve, so it is counted as
        // UNKNOWN_KEY (never resolved by guessing, never dropped)
        unmapped.add(new Unmapped(runKey, user, t.taskId(), t.topicKeyOversize().sha256(), UnmappedOutcome.UNKNOWN_KEY));
      }
      TaskMirror mirror =
          new TaskMirror(
              t.taskId(), user, scope.preparationId(), t.programDayId(), t.subjectKey(), t.topicKey(), t.topicKeyOversize(), topicId,
              t.type(), t.title(), t.titleDigest(), t.targetQuestions(), t.status(), t.carriedFromTaskId(), t.carryCount(),
              t.sortOrder(), t.completedAt(), t.createdAt(), t.updatedAt(), t.cancelNote(), t.cancelNoteDigest(), t.rowSha256(),
              position, PlannerOrigin.MIGRATION_BASELINE, now);
      if (mirrors.upsertTask(mirror, now)) {
        written++;
      }
    }

    // days
    for (PlannerDayRow d : b.days()) {
      LocalDate typed = PlannerLegacyValues.UNREPRESENTABLE.equals(d.dayDate()) ? null : LocalDate.parse(d.dayDate());
      ProgramDayMirror mirror =
          new ProgramDayMirror(
              d.programDayId(), user, scope.preparationId(), d.dayDate(), typed, d.dayNumber(), d.phase(), d.isBuffer(),
              d.isExamDay(), d.isRestDay(), d.note(), d.noteDigest(), d.editNote(), d.editNoteDigest(), d.editedAt(), d.closedAt(),
              d.createdAt(), d.updatedAt(), d.rowSha256(), position, PlannerOrigin.MIGRATION_BASELINE, now);
      if (mirrors.upsertDay(mirror, now)) {
        written++;
      }
    }

    // T7 sealed records at the seal point = this baseline page
    Map<UUID, List<String>> taskShasByDay = new LinkedHashMap<>();
    for (PlannerTaskRow t : b.tasks()) {
      taskShasByDay.computeIfAbsent(t.programDayId(), k -> new ArrayList<>()).add(t.rowSha256());
    }
    int sealed = 0;
    for (PlannerDayRow d : b.days()) {
      if (!d.sealed()) {
        continue;
      }
      List<String> shas = taskShasByDay.getOrDefault(d.programDayId(), List.of());
      SealedDayRecord record =
          new SealedDayRecord(
              UUID.randomUUID(), d.programDayId(), user, scope.preparationId(), d.dayDate(), d.closedAt(), SealOrigin.MIGRATION_BASELINE,
              d.rowSha256(), PlannerRowDigest.taskSetSha256(shas), shas.size(), position, now, now);
      if (sealedDays.recordIfAbsent(record)) {
        sealed++;
      }
    }

    // the post-seal log of the re-baseline (after the upserts: a STALE_POSITION refusal rolls the learner back first)
    for (PostSealChange c : rebaselined) {
      sealedDays.appendPostSealChange(c);
    }

    for (Unmapped u : unmapped) {
      mirrors.recordUnmapped(u, now);
    }
    return new LearnerOutcome(written, sealed, unmapped.size());
  }

  /**
   * One {@code MIGRATION_BASELINE} {@code 'rebaselined'} post-seal row at the re-baseline watermark (D-W8-A-15). Called
   * only while scanning, before the learner's first write; at watermark 0 it throws {@link UnkeyedRebaselineException}.
   */
  private static PostSealChange rebaselined(UUID day, UUID task, String before, String after, long watermark, Instant now) {
    if (watermark < 1) {
      throw new UnkeyedRebaselineException();
    }
    return new PostSealChange(
        UUID.randomUUID(), day, task, watermark, ChangeCause.REBASELINED, before, after, PlannerOrigin.MIGRATION_BASELINE, now, now);
  }

  private PlannerTopicResolution resolve(UUID pin, String subjectKey, String topicKey, Map<String, PlannerTopicResolution> resolutions) {
    String key = pin + "\u0000" + (subjectKey == null ? "\u0001" : "\u0002" + subjectKey) + "\u0000" + topicKey;
    PlannerTopicResolution cached = resolutions.get(key);
    if (cached != null) {
      return cached;
    }
    PlannerTopicResolution r = Objects.requireNonNull(topics.resolve(pin, subjectKey, topicKey), "topic resolution");
    resolutions.put(key, r);
    return r;
  }

  // ============================================================================================ integrity

  /**
   * Fails closed unless every served row re-digests (W8-D {@link PlannerRowDigest}, the shared {@code planner.row-digest.v1}
   * rules) to its served {@code rowSha256}, every raw free text matches its served digest, a topic key's form is the T2
   * form, and no row id repeats. A mismatch means the baseline is not the legacy state it claims to be.
   */
  static void verifyIntegrity(LearnerPlannerBaseline b) {
    Set<UUID> dayIds = new HashSet<>();
    for (PlannerDayRow d : b.days()) {
      if (!dayIds.add(d.programDayId())) {
        throw new IllegalStateException("the baseline repeats a program day id");
      }
      requireTextDigest(d.note(), d.noteDigest(), "note");
      requireTextDigest(d.editNote(), d.editNoteDigest(), "editNote");
      if (!BaselineRowStates.digestMatches(b.userId(), d)) {
        throw new IllegalStateException("a baseline program day's rowSha256 does not match its row state");
      }
    }
    Set<UUID> taskIds = new HashSet<>();
    for (PlannerTaskRow t : b.tasks()) {
      if (!taskIds.add(t.taskId())) {
        throw new IllegalStateException("the baseline repeats a task id");
      }
      requireTextDigest(t.title(), t.titleDigest(), "title");
      requireTextDigest(t.cancelNote(), t.cancelNoteDigest(), "cancelNote");
      if (t.topicKeyOversize() != null && t.topicKeyOversize().length() <= PlannerLegacyValues.MAX_KEY_CODE_POINTS) {
        // the digest length is the UTF-8 byte count (>= the code-point count), so <= 128 bytes proves the key is not oversize
        throw new IllegalStateException("an oversize topic key digest is not longer than 128 code points");
      }
      if (!BaselineRowStates.digestMatches(b.userId(), t)) {
        throw new IllegalStateException("a baseline task's rowSha256 does not match its row state");
      }
    }
  }

  private static void requireTextDigest(String raw, TextDigest digest, String field) {
    if (raw == null) {
      if (digest != null) {
        throw new IllegalStateException("a baseline " + field + " digest without its raw value");
      }
      return;
    }
    if (digest == null || !PlannerRowDigest.textDigest(raw).equals(digest)) {
      throw new IllegalStateException("a baseline " + field + " does not match its served digest");
    }
  }

  // ============================================================================================ misc

  /**
   * A re-baseline must log a change of an already-sealed day, but the page was read at planner fact stream watermark 0:
   * no fact position can key the post-seal row (V020 {@code CHECK source_position >= 1}). Thrown before the learner's
   * first write; the learner is rejected {@code INTEGRITY_VIOLATION} (fail closed, nothing overwritten, nothing dropped).
   */
  private static final class UnkeyedRebaselineException extends RuntimeException {
    UnkeyedRebaselineException() {
      super(
          "a re-baseline changes a sealed day at planner fact stream watermark 0: no fact position keys its post-seal row,"
              + " so the learner is rejected INTEGRITY_VIOLATION (fail closed, never dropped)",
          null, false, false);
    }
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  private static final class Tally {
    final String runKey;
    boolean alreadyCompleted;
    int imported;
    int skipped;
    int mirrorRowsWritten;
    int sealedRecordsWritten;
    int unmapped;
    final Map<RejectionReason, Integer> rejected = new EnumMap<>(RejectionReason.class);

    Tally(String runKey) {
      this.runKey = runKey;
    }

    PlannerBackfillSummary summary() {
      return new PlannerBackfillSummary(runKey, alreadyCompleted, imported, rejected, skipped, mirrorRowsWritten, sealedRecordsWritten, unmapped);
    }
  }
}
