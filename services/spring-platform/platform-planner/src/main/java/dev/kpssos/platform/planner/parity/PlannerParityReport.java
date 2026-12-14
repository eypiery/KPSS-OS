package dev.kpssos.platform.planner.parity;

import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import dev.kpssos.platform.planner.store.PlannerParityStore;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

/**
 * W8-K — one run of the §M33 Planner reconciliation (WAVE8_EXECUTION_BRIEF §4 W8-K): per learner the five checks, the
 * global program-output check, and the verdict {@code CLEAN | DRIFT | NOT_COMPARED | NO_COMPARABLE_LEARNERS}.
 *
 * <ul>
 *   <li>{@link Verdict#NO_COMPARABLE_LEARNERS}: zero learners compared (never CLEAN);</li>
 *   <li>{@link Verdict#DRIFT}: at least one learner drifted or a global finding exists;</li>
 *   <li>{@link Verdict#NOT_COMPARED}: no drift, but at least one learner is still {@code LAGGING} after the retries (the
 *       run cannot call the tail clean; it is not recordable, because V020 lists only the three settled verdicts);</li>
 *   <li>{@link Verdict#CLEAN}: otherwise ({@code compared >= 1}). Learners parked by the backfill ({@code NO_BASELINE},
 *       {@code INELIGIBLE}, ...) are {@code NOT_COMPARED} with their reason and do not block CLEAN.</li>
 * </ul>
 * Informational counts ({@code restDayResets}, legacy ledger anomalies, post-seal changes, the program classification)
 * are reported and never drift. The artifact is canonical JSON (sorted keys, no wall-clock value), so its sha256 is a
 * deterministic function of the compared states. Immutable.
 */
public record PlannerParityReport(
    Verdict verdict,
    String consumer,
    String runKey,
    LocalDate asOf,
    List<LearnerResult> learners,
    List<Finding> globalFindings,
    ProgramCheck program) {

  public enum Verdict {
    CLEAN,
    DRIFT,
    NOT_COMPARED,
    NO_COMPARABLE_LEARNERS
  }

  /** The check a finding belongs to (1-5 of the brief, plus the position and shadow-health gates). */
  public enum Check {
    POSITION,
    SHADOW,
    ACTIVE_STATE,
    LEDGER,
    SEALED_HISTORY,
    PROGRAM_OUTPUT,
    DECISION_REPLAY
  }

  public enum LearnerStatus {
    CLEAN,
    DRIFT,
    NOT_COMPARED
  }

  /** Why a learner was not compared: {@code LAGGING}, a backfill rejection reason, or no usable backfill. */
  public enum NotComparedReason {
    LAGGING,
    NO_BASELINE,
    ELIGIBILITY_NOT_ESTABLISHED,
    INELIGIBLE,
    INTEGRITY_VIOLATION,
    BACKFILL_IN_PROGRESS,
    NOT_BACKFILLED
  }

  /** The per-learner program classification of check 4 (informational, never drift). */
  public enum ProgramClass {
    MATCHES_CANONICAL,
    APPENDED,
    CARRIED,
    IMPORTED_OR_OTHER
  }

  /** One drift finding: a code and the row / link / date it names (keys and digests only, never a raw value). */
  public record Finding(Check check, String code, String ref) implements Comparable<Finding> {
    public Finding {
      Objects.requireNonNull(check, "check");
      Objects.requireNonNull(code, "code");
      Objects.requireNonNull(ref, "ref");
    }

    @Override
    public int compareTo(Finding o) {
      int c = check.compareTo(o.check);
      if (c != 0) {
        return c;
      }
      c = code.compareTo(o.code);
      return c != 0 ? c : ref.compareTo(o.ref);
    }

    Map<String, Object> toMap() {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("check", check.name());
      m.put("code", code);
      m.put("ref", ref);
      return m;
    }
  }

  /** Check 2 counts of the legacy ledger (T11), plus its anomaly counts (never drift). */
  public record LedgerInfo(
      int carriedOut, int carryoverLinks, int restDayLinks, int blocked, int blockedDateUnknown, int restDayResets, Map<String, Integer> legacyAnomalies) {
    public LedgerInfo {
      legacyAnomalies = Collections.unmodifiableMap(new TreeMap<>(legacyAnomalies));
    }

    public int legacyAnomalyCount() {
      return legacyAnomalies.values().stream().mapToInt(Integer::intValue).sum();
    }

    Map<String, Object> toMap() {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("carriedOut", carriedOut);
      m.put("carryoverLinks", carryoverLinks);
      m.put("restDayLinks", restDayLinks);
      m.put("blocked", blocked);
      m.put("blockedDateUnknown", blockedDateUnknown);
      m.put("restDayResets", restDayResets);
      m.put("legacyAnomalies", new LinkedHashMap<String, Object>(legacyAnomalies));
      return m;
    }
  }

  /** Check 3 counts. */
  public record SealedInfo(int legacySealedDays, int records, int postSealChanges, int daysWithPostSealChanges) {
    Map<String, Object> toMap() {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("legacySealedDays", legacySealedDays);
      m.put("records", records);
      m.put("postSealChanges", postSealChanges);
      m.put("daysWithPostSealChanges", daysWithPostSealChanges);
      return m;
    }
  }

  /** Check 5 counts. */
  public record ReplayInfo(int factsRead, int carryReplayed, int reconcileReplayed) {
    Map<String, Object> toMap() {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("factsRead", factsRead);
      m.put("carryReplayed", carryReplayed);
      m.put("reconcileReplayed", reconcileReplayed);
      return m;
    }
  }

  /**
   * One learner's result. The check details ({@code ledger}, {@code sealed}, {@code replay}, {@code program}) are present
   * iff the learner was compared at an equal position.
   *
   * @param appliedPosition the Spring applied position the decision used ({@code null} when there is none)
   * @param pagePosition the page's {@code plannerFactStreamPosition}
   * @param incidents the shadow incidents recorded for the learner (any is drift: fail closed)
   */
  public record LearnerResult(
      UUID userId,
      LearnerStatus status,
      NotComparedReason notComparedReason,
      Long appliedPosition,
      long pagePosition,
      int incidents,
      List<Finding> findings,
      LedgerInfo ledger,
      SealedInfo sealed,
      ReplayInfo replay,
      ProgramClass program) {

    public LearnerResult {
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(status, "status");
      findings = List.copyOf(new TreeSet<>(findings));
      if ((status == LearnerStatus.NOT_COMPARED) != (notComparedReason != null)) {
        throw new IllegalArgumentException("a not-compared reason is present iff the learner was not compared");
      }
      if ((status == LearnerStatus.DRIFT) != !findings.isEmpty()) {
        throw new IllegalArgumentException("a learner drifts iff it has a finding");
      }
    }

    public boolean compared() {
      return status != LearnerStatus.NOT_COMPARED;
    }

    Map<String, Object> toMap() {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("userId", userId.toString());
      m.put("status", status.name());
      m.put("notComparedReason", notComparedReason == null ? null : notComparedReason.name());
      m.put("appliedPosition", appliedPosition);
      m.put("pagePosition", pagePosition);
      m.put("incidents", incidents);
      m.put("findings", findingMaps(findings));
      m.put("ledger", ledger == null ? null : ledger.toMap());
      m.put("sealed", sealed == null ? null : sealed.toMap());
      m.put("replay", replay == null ? null : replay.toMap());
      m.put("program", program == null ? null : program.name());
      return m;
    }
  }

  /** The global (function-level) program-output check: {@code ProgramSliceV1} against the W8-Q corpus. */
  public record ProgramCheck(String corpusSha256, int cases, int mismatches) {
    Map<String, Object> toMap() {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("corpusSha256", corpusSha256);
      m.put("cases", cases);
      m.put("mismatches", mismatches);
      return m;
    }
  }

  public PlannerParityReport {
    Objects.requireNonNull(verdict, "verdict");
    Objects.requireNonNull(consumer, "consumer");
    Objects.requireNonNull(runKey, "runKey");
    Objects.requireNonNull(asOf, "asOf");
    learners = List.copyOf(learners);
    globalFindings = List.copyOf(new TreeSet<>(globalFindings));
    Objects.requireNonNull(program, "program");
    if (verdict != verdictOf(learners, globalFindings)) {
      throw new IllegalArgumentException("the verdict is derived from the learners and the global findings");
    }
  }

  /** Builds a report, deriving its verdict. */
  public static PlannerParityReport of(
      String consumer, String runKey, LocalDate asOf, List<LearnerResult> learners, List<Finding> globalFindings, ProgramCheck program) {
    return new PlannerParityReport(verdictOf(learners, globalFindings), consumer, runKey, asOf, learners, globalFindings, program);
  }

  /** The verdict rule (see the class comment). */
  public static Verdict verdictOf(List<LearnerResult> learners, List<Finding> globalFindings) {
    long compared = learners.stream().filter(LearnerResult::compared).count();
    if (compared == 0) {
      return Verdict.NO_COMPARABLE_LEARNERS;
    }
    if (!globalFindings.isEmpty() || learners.stream().anyMatch(l -> l.status() == LearnerStatus.DRIFT)) {
      return Verdict.DRIFT;
    }
    if (learners.stream().anyMatch(l -> l.notComparedReason() == NotComparedReason.LAGGING)) {
      return Verdict.NOT_COMPARED;
    }
    return Verdict.CLEAN;
  }

  public int legacyLearners() {
    return learners.size();
  }

  public int compared() {
    return (int) learners.stream().filter(LearnerResult::compared).count();
  }

  public int notCompared() {
    return learners.size() - compared();
  }

  public int lagging() {
    return (int) learners.stream().filter(l -> l.notComparedReason() == NotComparedReason.LAGGING).count();
  }

  public int driftedLearners() {
    return (int) learners.stream().filter(l -> l.status() == LearnerStatus.DRIFT).count();
  }

  /** Every not-compared reason with its count (every reason present, 0 when none). */
  public Map<NotComparedReason, Integer> notComparedByReason() {
    Map<NotComparedReason, Integer> m = new EnumMap<>(NotComparedReason.class);
    for (NotComparedReason r : NotComparedReason.values()) {
      m.put(r, 0);
    }
    learners.stream().filter(l -> !l.compared()).forEach(l -> m.merge(l.notComparedReason(), 1, Integer::sum));
    return Collections.unmodifiableMap(m);
  }

  /** Drifted learners per check (a learner counts once per check it drifted on). */
  public Map<Check, Integer> driftByCheck() {
    Map<Check, Integer> m = new EnumMap<>(Check.class);
    for (Check c : Check.values()) {
      m.put(c, 0);
    }
    for (LearnerResult l : learners) {
      l.findings().stream().map(Finding::check).distinct().forEach(c -> m.merge(c, 1, Integer::sum));
    }
    for (Check c : globalFindings.stream().map(Finding::check).distinct().toList()) {
      m.merge(c, 1, Integer::sum);
    }
    return Collections.unmodifiableMap(m);
  }

  /** The informational totals over the compared learners (never drift). */
  public Map<String, Object> informational() {
    int restDayResets = 0;
    int legacyAnomalies = 0;
    int postSeal = 0;
    int carryReplayed = 0;
    int reconcileReplayed = 0;
    Map<String, Object> programCounts = new LinkedHashMap<>();
    for (ProgramClass p : ProgramClass.values()) {
      programCounts.put(p.name(), 0);
    }
    for (LearnerResult l : learners) {
      if (l.ledger() != null) {
        restDayResets += l.ledger().restDayResets();
        legacyAnomalies += l.ledger().legacyAnomalyCount();
      }
      if (l.sealed() != null) {
        postSeal += l.sealed().postSealChanges();
      }
      if (l.replay() != null) {
        carryReplayed += l.replay().carryReplayed();
        reconcileReplayed += l.replay().reconcileReplayed();
      }
      if (l.program() != null) {
        programCounts.merge(l.program().name(), 1, (a, b) -> (Integer) a + (Integer) b);
      }
    }
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("restDayResets", restDayResets);
    m.put("legacyLedgerAnomalies", legacyAnomalies);
    m.put("postSealChanges", postSeal);
    m.put("carryReplayed", carryReplayed);
    m.put("reconcileReplayed", reconcileReplayed);
    m.put("program", programCounts);
    return m;
  }

  private Map<String, Object> header() {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("report", "planner.parity.v1");
    m.put("verdict", verdict.name());
    m.put("consumer", consumer);
    m.put("runKey", runKey);
    m.put("asOf", asOf.toString());
    m.put("legacyLearners", legacyLearners());
    m.put("compared", compared());
    m.put("notCompared", notCompared());
    Map<String, Object> reasons = new LinkedHashMap<>();
    notComparedByReason().forEach((k, v) -> reasons.put(k.name(), v));
    m.put("notComparedByReason", reasons);
    m.put("driftedLearners", driftedLearners());
    Map<String, Object> byCheck = new LinkedHashMap<>();
    driftByCheck().forEach((k, v) -> byCheck.put(k.name(), v));
    m.put("driftByCheck", byCheck);
    m.put("globalFindings", findingMaps(globalFindings));
    m.put("program", program.toMap());
    m.put("informational", informational());
    return m;
  }

  /** The full artifact: the header plus every learner result (canonical JSON). */
  public String toJson() {
    Map<String, Object> m = header();
    List<Object> rows = new ArrayList<>();
    learners.forEach(l -> rows.add(l.toMap()));
    m.put("learners", rows);
    return PlannerRowDigest.canonicalJson(m);
  }

  /** sha256 of {@link #toJson()}. */
  public String artifactSha256() {
    return PlannerRowDigest.sha256Hex(PlannerRowDigest.utf8(toJson()));
  }

  /** The number recorded as {@code drift_count}: drifted learners plus global findings (0 unless the verdict is DRIFT). */
  public int driftCount() {
    return verdict == Verdict.DRIFT ? driftedLearners() + globalFindings.size() : 0;
  }

  /** Whether V020 can record this verdict ({@code NOT_COMPARED} is not one of its three settled verdicts). */
  public boolean recordable() {
    return verdict != Verdict.NOT_COMPARED;
  }

  /**
   * The {@code planner_record_parity_report} row: the header plus at most {@code maxLearners} not-clean learner results
   * (the artifact holds them all; its sha256 is recorded).
   */
  public PlannerParityStore.ParityReport toParityReport(int maxLearners) {
    if (!recordable()) {
      throw new IllegalStateException("a NOT_COMPARED (lagging) run is not recordable");
    }
    Map<String, Object> summary = header();
    List<Object> notClean = new ArrayList<>();
    learners.stream().filter(l -> l.status() != LearnerStatus.CLEAN).limit(Math.max(0, maxLearners)).forEach(l -> notClean.add(l.toMap()));
    summary.put("notCleanLearners", notClean);
    PlannerParityStore.ParityVerdict v = PlannerParityStore.ParityVerdict.valueOf(verdict.name());
    return new PlannerParityStore.ParityReport(v, compared(), notCompared(), driftCount(), PlannerRowDigest.canonicalJson(summary), artifactSha256());
  }

  /**
   * The checks 1-3 projection (plus the position / shadow gates) that the TypeScript {@code expected-planner-state.ts}
   * recomputes independently: per learner its status, reason, positions, the findings of those checks and the ledger and
   * sealed counts, plus the verdict over those findings alone.
   */
  public String independentProjection() {
    List<Object> rows = new ArrayList<>();
    boolean drift = false;
    int compared = 0;
    boolean lagging = false;
    for (LearnerResult l : learners) {
      List<Finding> f = l.findings().stream().filter(x -> x.check() != Check.PROGRAM_OUTPUT && x.check() != Check.DECISION_REPLAY).toList();
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("userId", l.userId().toString());
      m.put("status", !l.compared() ? LearnerStatus.NOT_COMPARED.name() : f.isEmpty() ? LearnerStatus.CLEAN.name() : LearnerStatus.DRIFT.name());
      m.put("notComparedReason", l.notComparedReason() == null ? null : l.notComparedReason().name());
      m.put("appliedPosition", l.appliedPosition());
      m.put("pagePosition", l.pagePosition());
      m.put("findings", findingMaps(f));
      m.put("ledger", l.ledger() == null ? null : l.ledger().toMap());
      m.put("sealed", l.sealed() == null ? null : l.sealed().toMap());
      rows.add(m);
      if (l.compared()) {
        compared++;
      }
      drift |= !f.isEmpty();
      lagging |= l.notComparedReason() == NotComparedReason.LAGGING;
    }
    String v = compared == 0 ? Verdict.NO_COMPARABLE_LEARNERS.name() : drift ? Verdict.DRIFT.name() : lagging ? Verdict.NOT_COMPARED.name() : Verdict.CLEAN.name();
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("asOf", asOf.toString());
    m.put("verdict", v);
    m.put("learners", rows);
    return PlannerRowDigest.canonicalJson(m);
  }

  private static List<Object> findingMaps(List<Finding> findings) {
    List<Object> out = new ArrayList<>();
    findings.forEach(f -> out.add(f.toMap()));
    return out;
  }
}
