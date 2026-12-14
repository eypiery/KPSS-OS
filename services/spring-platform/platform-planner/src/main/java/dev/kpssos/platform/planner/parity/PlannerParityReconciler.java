package dev.kpssos.platform.planner.parity;

import dev.kpssos.platform.planner.domain.program.ProgramSliceV1;
import dev.kpssos.platform.planner.parity.PlannerParityReport.Check;
import dev.kpssos.platform.planner.parity.PlannerParityReport.Finding;
import dev.kpssos.platform.planner.parity.PlannerParityReport.LearnerResult;
import dev.kpssos.platform.planner.parity.PlannerParityReport.LearnerStatus;
import dev.kpssos.platform.planner.parity.PlannerParityReport.NotComparedReason;
import dev.kpssos.platform.planner.parity.PlannerParityReport.ProgramCheck;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerBaselinePage;
import dev.kpssos.platform.planner.port.PlannerBaselinePort;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import dev.kpssos.platform.planner.store.PlannerBackfillStore;
import dev.kpssos.platform.planner.store.PlannerMirrorStore;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.ProgramDayMirror;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.TaskMirror;
import dev.kpssos.platform.planner.store.PlannerParityStore;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore;
import dev.kpssos.platform.planner.store.SealedDayStore;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * W8-K — the §M33 Planner reconciliation (WAVE8_EXECUTION_BRIEF §2 T7 / T11 / T12, §4 W8-K). It sees ports and stores
 * only: the legacy side is a FRESH {@code planner.get-planner-baseline} page set ({@link PlannerBaselinePort}), the Spring
 * side the W8-E stores over the runtime role, the recorded facts come through {@link PlannerRecordedFactPort}, and the
 * program check uses W8-D's {@link ProgramSliceV1} against W8-Q's corpus. It writes nothing except the optional report
 * row ({@link #record}, through {@code planner_record_parity_report}).
 *
 * <p><b>Position gate (check 1's precondition).</b> A learner is compared only when its applied position equals the
 * page's {@code plannerFactStreamPosition}. Applied position = the learner's {@code planner_apply_cursor.applied_sequence}
 * (the backfill watermark when no tail fact was applied since; with no cursor yet, the watermark of the learner's latest
 * completed checkpoint). Applied &lt; page: {@code NOT_COMPARED / LAGGING} (re-read up to {@code lagRetries} times);
 * applied &gt; page: {@code DRIFT} (Spring ahead of the source); no cursor and no completed checkpoint: {@code
 * NOT_COMPARED} with the run's rejection reason ({@code NO_BASELINE}, {@code INELIGIBLE}, ...), {@code
 * BACKFILL_IN_PROGRESS} or {@code NOT_BACKFILLED}. Per-row {@code source_position} is never used for this decision.
 * A halted cursor or any recorded shadow incident of the learner is drift (fail closed).
 *
 * <p><b>Checks at an equal position:</b> 1 active state, 2 T11 ledger, 3 sealed history, 4 program output (global
 * function-level check plus the per-learner informational classification), 5 decision replay — {@link
 * PlannerLearnerChecks}.
 */
public final class PlannerParityReconciler {

  /** Sleeps between lag retries (a test passes a no-op). */
  @FunctionalInterface
  public interface Sleeper {
    void sleep(Duration duration) throws InterruptedException;
  }

  /**
   * @param consumer the shadow consumer whose cursors and incidents are read
   * @param runKey the backfill run whose rejections explain a not-compared learner
   * @param pageSize learners per baseline page (1..10)
   * @param asOf the explicit "today" of the ledger's {@code blocked} set (no wall clock)
   * @param lagRetries how many times a pass with a lagging learner is repeated
   */
  public record Options(String consumer, String runKey, int pageSize, LocalDate asOf, int lagRetries, Duration lagDelay) {
    public Options {
      PlannerLegacyValues.requireToken(consumer, 200, "consumer");
      PlannerLegacyValues.requireToken(runKey, 200, "runKey");
      if (pageSize < 1 || pageSize > PlannerBaselinePage.MAX_LEARNERS) {
        throw new IllegalArgumentException("pageSize must be 1.." + PlannerBaselinePage.MAX_LEARNERS);
      }
      Objects.requireNonNull(asOf, "asOf");
      if (lagRetries < 0) {
        throw new IllegalArgumentException("lagRetries is never negative");
      }
      Objects.requireNonNull(lagDelay, "lagDelay");
    }
  }

  private final PlannerBaselinePort baseline;
  private final PlannerMirrorStore mirrors;
  private final SealedDayStore sealedDays;
  private final PlannerShadowCursorStore cursors;
  private final PlannerBackfillStore backfill;
  private final PlannerParityStore parity;
  private final PlannerRecordedFactPort facts;
  private final ProgramSliceV1 program;
  private final ProgramSliceCorpus corpus;
  private final Options options;
  private final Sleeper sleeper;

  public PlannerParityReconciler(
      PlannerBaselinePort baseline,
      PlannerMirrorStore mirrors,
      SealedDayStore sealedDays,
      PlannerShadowCursorStore cursors,
      PlannerBackfillStore backfill,
      PlannerParityStore parity,
      PlannerRecordedFactPort facts,
      ProgramSliceV1 program,
      ProgramSliceCorpus corpus,
      Options options,
      Sleeper sleeper) {
    this.baseline = Objects.requireNonNull(baseline, "baseline");
    this.mirrors = Objects.requireNonNull(mirrors, "mirrors");
    this.sealedDays = Objects.requireNonNull(sealedDays, "sealedDays");
    this.cursors = Objects.requireNonNull(cursors, "cursors");
    this.backfill = Objects.requireNonNull(backfill, "backfill");
    this.parity = Objects.requireNonNull(parity, "parity");
    this.facts = Objects.requireNonNull(facts, "facts");
    this.program = Objects.requireNonNull(program, "program");
    this.corpus = Objects.requireNonNull(corpus, "corpus");
    this.options = Objects.requireNonNull(options, "options");
    this.sleeper = Objects.requireNonNull(sleeper, "sleeper");
  }

  /** One reconciliation: full passes over the baseline, repeated while a learner lags (up to {@code lagRetries}). */
  public PlannerParityReport run() throws InterruptedException {
    List<Finding> programFindings = PlannerLearnerChecks.programSlice(program, corpus);
    ProgramCheck programCheck = new ProgramCheck(corpus.sha256(), corpus.cases().size(), programFindings.size());
    PlannerParityReport report = null;
    for (int attempt = 0; attempt <= options.lagRetries(); attempt++) {
      if (attempt > 0) {
        sleeper.sleep(options.lagDelay());
      }
      report = pass(programFindings, programCheck);
      if (report.verdict() != PlannerParityReport.Verdict.NOT_COMPARED) {
        break;
      }
    }
    return report;
  }

  private PlannerParityReport pass(List<Finding> programFindings, ProgramCheck programCheck) {
    Map<UUID, Integer> incidents = new HashMap<>();
    for (PlannerParityStore.IncidentRow row : parity.incidentsOf(options.consumer())) {
      incidents.merge(row.userId(), 1, Integer::sum);
    }
    List<LearnerResult> results = new ArrayList<>();
    Set<UUID> seen = new HashSet<>();
    UUID after = null;
    while (true) {
      PlannerBaselinePage page = baseline.fetchPage(after, options.pageSize());
      for (LearnerPlannerBaseline learner : page.learners()) {
        seen.add(learner.userId());
        results.add(learner(learner, incidents.getOrDefault(learner.userId(), 0)));
      }
      if (!page.hasNext()) {
        break;
      }
      after = page.nextAfterUserId();
    }
    List<Finding> global = new ArrayList<>(programFindings);
    incidents.keySet().stream()
        .filter(u -> !seen.contains(u))
        .forEach(u -> global.add(new Finding(Check.SHADOW, "INCIDENT_FOR_UNKNOWN_LEARNER", "user:" + u)));
    return PlannerParityReport.of(options.consumer(), options.runKey(), options.asOf(), results, global, programCheck);
  }

  /** The position decision and, at an equal position, checks 1-5 for one learner. */
  LearnerResult learner(LearnerPlannerBaseline page, int incidentCount) {
    UUID user = page.userId();
    long pagePosition = page.plannerFactStreamPosition();
    List<Finding> gate = new ArrayList<>();
    if (incidentCount > 0) {
      gate.add(new Finding(Check.SHADOW, "SHADOW_INCIDENT_RECORDED", "user:" + user));
    }
    Long applied;
    Optional<PlannerShadowCursorStore.CursorRow> cursor = cursors.find(options.consumer(), user);
    if (cursor.isPresent()) {
      applied = cursor.get().appliedSequence();
      if (cursor.get().status() == PlannerShadowCursorStore.CursorStatus.HALTED) {
        gate.add(new Finding(Check.SHADOW, "SHADOW_HALTED", "user:" + user));
      }
    } else {
      Optional<PlannerBackfillStore.CheckpointRow> checkpoint = backfill.checkpoint(options.runKey(), user);
      NotComparedReason reason = null;
      if (checkpoint.isPresent() && checkpoint.get().status() == PlannerBackfillStore.CheckpointStatus.REJECTED) {
        reason = NotComparedReason.valueOf(checkpoint.get().rejectionReason().name());
      } else if (checkpoint.isPresent() && checkpoint.get().status() == PlannerBackfillStore.CheckpointStatus.IN_PROGRESS) {
        reason = NotComparedReason.BACKFILL_IN_PROGRESS;
      }
      Optional<PlannerBackfillStore.CheckpointRow> completed = reason == null ? backfill.latestCompleted(user) : Optional.empty();
      if (completed.isEmpty()) {
        if (reason == null) {
          reason = NotComparedReason.NOT_BACKFILLED;
        }
        return gate.isEmpty()
            ? notCompared(user, reason, null, pagePosition, incidentCount)
            : drift(user, null, pagePosition, incidentCount, gate);
      }
      applied = completed.get().watermark().plannerFactStream();
    }
    if (applied > pagePosition) {
      gate.add(new Finding(Check.POSITION, "SPRING_AHEAD_OF_SOURCE", "user:" + user));
    }
    if (applied < pagePosition) {
      return gate.isEmpty()
          ? notCompared(user, NotComparedReason.LAGGING, applied, pagePosition, incidentCount)
          : drift(user, applied, pagePosition, incidentCount, gate);
    }
    if (applied > pagePosition) {
      return drift(user, applied, pagePosition, incidentCount, gate);
    }

    List<ProgramDayMirror> days = mirrors.daysOf(user);
    List<TaskMirror> tasks = mirrors.tasksOf(user);
    List<Finding> findings = new ArrayList<>(gate);
    findings.addAll(PlannerLearnerChecks.activeState(page, days, tasks));
    PlannerLearnerChecks.LedgerOutcome ledger = PlannerLearnerChecks.ledger(page, days, tasks, options.asOf());
    findings.addAll(ledger.findings());
    Map<UUID, Integer> postSeal = new HashMap<>();
    for (PlannerDayRow d : page.days()) {
      if (d.sealed()) {
        postSeal.put(d.programDayId(), sealedDays.postSealChangesOf(d.programDayId()).size());
      }
    }
    PlannerLearnerChecks.SealedOutcome sealed = PlannerLearnerChecks.sealedHistory(page, sealedDays.sealedOf(user), postSeal);
    findings.addAll(sealed.findings());
    PlannerLearnerChecks.ReplayOutcome replay = PlannerLearnerChecks.decisionReplay(facts.taskFactsOf(user), pagePosition);
    findings.addAll(replay.findings());
    PlannerParityReport.ProgramClass programClass = PlannerLearnerChecks.programClass(page, program);
    return new LearnerResult(
        user,
        findings.isEmpty() ? LearnerStatus.CLEAN : LearnerStatus.DRIFT,
        null,
        applied,
        pagePosition,
        incidentCount,
        findings,
        ledger.info(),
        sealed.info(),
        replay.info(),
        programClass);
  }

  private static LearnerResult notCompared(UUID user, NotComparedReason reason, Long applied, long page, int incidents) {
    return new LearnerResult(user, LearnerStatus.NOT_COMPARED, reason, applied, page, incidents, List.of(), null, null, null, null);
  }

  private static LearnerResult drift(UUID user, Long applied, long page, int incidents, List<Finding> findings) {
    return new LearnerResult(user, LearnerStatus.DRIFT, null, applied, page, incidents, findings, null, null, null, null);
  }

  /** Appends the report row through {@code planner_record_parity_report} (at most 50 not-clean learners in the summary). */
  public static UUID record(PlannerParityStore store, PlannerParityReport report) {
    return store.recordParityReport(report.toParityReport(50));
  }
}
