package dev.kpssos.platform.assessment.parity;

import dev.kpssos.platform.assessment.domain.history.CanonicalJson;
import dev.kpssos.platform.assessment.domain.trend.SubjectTrend;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

/**
 * W9-R — immutable parity report of the Assessment reconciliation (WAVE9_EXECUTION_BRIEF §4 W9-R).
 *
 * <p>Run-level verdicts:
 *
 * <ul>
 *   <li>{@link Verdict#DRIFT}: any historical, grading, trend, or user-accounting finding exists;
 *   <li>{@link Verdict#NO_COMPARABLE_LEARNERS}: no drift, and {@code comparedUsers == 0} (or 0 grading cases in
 *       grading-only mode) — never {@code CLEAN};
 *   <li>{@link Verdict#AMBIGUOUS}: {@code comparedUsers >= 1}, no drift, and at least one compared learner has a
 *       {@code (date, createdAt)} trend tie (C9: never {@code CLEAN});
 *   <li>{@link Verdict#CLEAN}: {@code comparedUsers >= 1}, {@code comparedUsers + skippedIneligibleUsers ==
 *       sourceUsers}, all historical counts / per-type counts / T7 hashes, trends, and grading fixtures match.
 * </ul>
 *
 * Skipped ineligible/not-established users are reported with {@link LearnerStatus#SKIPPED_INELIGIBLE}, never counted as
 * matched and never as {@code DRIFT}. The full report is RFC 8785 canonical JSON, persisted via {@link #writeTo(Path)}.
 */
public record AssessmentParityReport(
    Verdict verdict,
    String runKey,
    boolean historicalChecked,
    boolean gradingChecked,
    boolean trendChecked,
    int sourceUsers,
    int comparedUsers,
    int skippedIneligibleUsers,
    int skippedExams,
    int unaccountedUsers,
    List<LearnerResult> learners,
    List<Finding> globalFindings,
    GradingCheck grading) {

  public static final String REPORT_TYPE = "assessment.parity.v1";

  public enum Verdict {
    CLEAN,
    DRIFT,
    AMBIGUOUS,
    SKIPPED_INELIGIBLE,
    NO_COMPARABLE_LEARNERS
  }

  public enum LearnerStatus {
    CLEAN,
    DRIFT,
    AMBIGUOUS,
    SKIPPED_INELIGIBLE,
    NOT_BACKFILLED
  }

  public enum Check {
    ACCOUNTING,
    HISTORICAL_WATERMARK,
    HISTORICAL_PROVENANCE,
    HISTORICAL_COUNT,
    HISTORICAL_HASH,
    TREND,
    GRADING
  }

  /** One parity finding (ids, codes, and counts only — no secret or raw credential). */
  public record Finding(Check check, String code, String ref) implements Comparable<Finding> {
    public Finding {
      Objects.requireNonNull(check, "check");
      Objects.requireNonNull(code, "code");
      Objects.requireNonNull(ref, "ref");
    }

    @Override
    public int compareTo(Finding o) {
      int c = check.compareTo(o.check);
      if (c != 0) return c;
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

  /** Summary of the {@code --grading} fixture check (present iff {@code gradingChecked}). */
  public record GradingCheck(int checked, int passed, int mismatches, List<Finding> findings) {
    public GradingCheck {
      findings = List.copyOf(new TreeSet<>(findings));
    }

    Map<String, Object> toMap() {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("checked", checked);
      m.put("passed", passed);
      m.put("mismatches", mismatches);
      m.put("findings", findingMaps(findings));
      return m;
    }
  }

  /** Per-learner parity result. */
  public record LearnerResult(
      UUID userId,
      LearnerStatus status,
      long legacyWatermark,
      Long storedWatermark,
      int legacyExamCount,
      int springExamCount,
      Map<String, Integer> legacyTypeCounts,
      Map<String, Integer> springTypeCounts,
      int recordHashesMatched,
      List<SubjectTrend> trendSubjects,
      List<String> ambiguousSubjectIds,
      List<Finding> findings) {

    public LearnerResult {
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(status, "status");
      legacyTypeCounts = Map.copyOf(new TreeMap<>(legacyTypeCounts));
      springTypeCounts = Map.copyOf(new TreeMap<>(springTypeCounts));
      trendSubjects = List.copyOf(trendSubjects);
      ambiguousSubjectIds = List.copyOf(ambiguousSubjectIds);
      findings = List.copyOf(new TreeSet<>(findings));
      if ((status == LearnerStatus.DRIFT) != !findings.isEmpty()) {
        throw new IllegalArgumentException("a learner has status DRIFT iff it has at least one finding");
      }
      if (status == LearnerStatus.AMBIGUOUS && ambiguousSubjectIds.isEmpty()) {
        throw new IllegalArgumentException("AMBIGUOUS learner must list ambiguousSubjectIds");
      }
    }

    public boolean compared() {
      return status == LearnerStatus.CLEAN || status == LearnerStatus.DRIFT || status == LearnerStatus.AMBIGUOUS;
    }

    Map<String, Object> toMap() {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("userId", userId.toString());
      m.put("status", status.name());
      m.put("legacyWatermark", legacyWatermark);
      m.put("storedWatermark", storedWatermark);
      m.put("legacyExamCount", legacyExamCount);
      m.put("springExamCount", springExamCount);
      m.put("legacyTypeCounts", new LinkedHashMap<String, Object>(legacyTypeCounts));
      m.put("springTypeCounts", new LinkedHashMap<String, Object>(springTypeCounts));
      m.put("recordHashesMatched", recordHashesMatched);
      List<Object> trends = new ArrayList<>(trendSubjects.size());
      for (SubjectTrend t : trendSubjects) {
        Map<String, Object> tm = new LinkedHashMap<>();
        tm.put("subjectId", t.subjectId());
        tm.put("lastThreeNetsChronological", t.lastThreeNetsChronological().stream().map(n -> n.setScale(2).toPlainString()).toList());
        tm.put("latestExamId", t.latestExamId().toString());
        trends.add(tm);
      }
      m.put("trendSubjects", trends);
      m.put("ambiguousSubjectIds", new ArrayList<>(ambiguousSubjectIds));
      m.put("findings", findingMaps(findings));
      return m;
    }
  }

  public AssessmentParityReport {
    Objects.requireNonNull(verdict, "verdict");
    learners = List.copyOf(learners);
    globalFindings = List.copyOf(new TreeSet<>(globalFindings));
    if (verdict != verdictOf(historicalChecked, gradingChecked, trendChecked, comparedUsers, learners, globalFindings, grading)) {
      throw new IllegalArgumentException("verdict disagrees with report state");
    }
  }

  public static AssessmentParityReport of(
      String runKey,
      boolean historicalChecked,
      boolean gradingChecked,
      boolean trendChecked,
      int sourceUsers,
      int comparedUsers,
      int skippedIneligibleUsers,
      int skippedExams,
      int unaccountedUsers,
      List<LearnerResult> learners,
      List<Finding> globalFindings,
      GradingCheck grading) {
    Verdict v = verdictOf(historicalChecked, gradingChecked, trendChecked, comparedUsers, learners, globalFindings, grading);
    return new AssessmentParityReport(
        v,
        runKey,
        historicalChecked,
        gradingChecked,
        trendChecked,
        sourceUsers,
        comparedUsers,
        skippedIneligibleUsers,
        skippedExams,
        unaccountedUsers,
        learners,
        globalFindings,
        grading);
  }

  public static Verdict verdictOf(
      boolean historicalChecked,
      boolean gradingChecked,
      boolean trendChecked,
      int comparedUsers,
      List<LearnerResult> learners,
      List<Finding> globalFindings,
      GradingCheck grading) {
    boolean anyDrift =
        !globalFindings.isEmpty()
            || learners.stream().anyMatch(l -> l.status() == LearnerStatus.DRIFT)
            || (grading != null && grading.mismatches() > 0);
    if (anyDrift) {
      return Verdict.DRIFT;
    }
    boolean requiresUsers = historicalChecked || trendChecked;
    if (requiresUsers && comparedUsers == 0) {
      return Verdict.NO_COMPARABLE_LEARNERS;
    }
    if (!requiresUsers && gradingChecked && (grading == null || grading.checked() == 0)) {
      return Verdict.NO_COMPARABLE_LEARNERS;
    }
    if (learners.stream().anyMatch(l -> l.status() == LearnerStatus.AMBIGUOUS)) {
      return Verdict.AMBIGUOUS;
    }
    return Verdict.CLEAN;
  }

  public int driftedUsers() {
    return (int) learners.stream().filter(l -> l.status() == LearnerStatus.DRIFT).count();
  }

  public int ambiguousUsers() {
    return (int) learners.stream().filter(l -> l.status() == LearnerStatus.AMBIGUOUS).count();
  }

  public boolean clean() {
    return verdict == Verdict.CLEAN;
  }

  /** Full report as RFC 8785 canonical JSON. */
  public String toJson() {
    return CanonicalJson.write(toJsonMap());
  }

  /** SHA-256 hex digest of {@link #toJson()}. */
  public String artifactSha256() {
    return CanonicalJson.sha256Hex(toJsonMap());
  }

  private Map<String, Object> toJsonMap() {
    // Reuses the exact same canonical structure without re-parsing
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("report", REPORT_TYPE);
    m.put("verdict", verdict.name());
    m.put("runKey", runKey);
    Map<String, Object> checks = new LinkedHashMap<>();
    checks.put("historical", historicalChecked);
    checks.put("grading", gradingChecked);
    checks.put("trend", trendChecked);
    m.put("checks", checks);
    m.put("sourceUsers", sourceUsers);
    m.put("comparedUsers", comparedUsers);
    m.put("skippedIneligibleUsers", skippedIneligibleUsers);
    m.put("skippedExams", skippedExams);
    m.put("unaccountedUsers", unaccountedUsers);
    m.put("driftedUsers", driftedUsers());
    m.put("ambiguousUsers", ambiguousUsers());
    m.put("globalFindings", findingMaps(globalFindings));
    m.put("grading", grading == null ? null : grading.toMap());
    List<Object> rows = new ArrayList<>(learners.size());
    for (LearnerResult l : learners) rows.add(l.toMap());
    m.put("learners", rows);
    return m;
  }

  /** Persists the canonical JSON report to {@code path}, creating parent directories if needed. */
  public void writeTo(Path path) throws IOException {
    Objects.requireNonNull(path, "path");
    Path parent = path.toAbsolutePath().getParent();
    if (parent != null) {
      Files.createDirectories(parent);
    }
    Files.writeString(path, toJson(), StandardCharsets.UTF_8);
  }

  /**
   * Independent projection that TypeScript {@code expected-assessment-state.ts} recomputes directly from raw inputs and
   * asserts equal against golden fixtures.
   */
  public String independentProjection() {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("verdict", verdict.name());
    m.put("sourceUsers", sourceUsers);
    m.put("comparedUsers", comparedUsers);
    m.put("skippedIneligibleUsers", skippedIneligibleUsers);
    m.put("skippedExams", skippedExams);
    m.put("unaccountedUsers", unaccountedUsers);
    m.put("globalFindings", findingMaps(globalFindings));
    List<Object> rows = new ArrayList<>(learners.size());
    for (LearnerResult l : learners) rows.add(l.toMap());
    m.put("learners", rows);
    return CanonicalJson.write(m);
  }

  private static List<Object> findingMaps(List<Finding> findings) {
    List<Object> out = new ArrayList<>(findings.size());
    for (Finding f : findings) out.add(f.toMap());
    return out;
  }
}
