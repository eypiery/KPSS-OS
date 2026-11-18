package dev.kpssos.platform.learning.parity;

import dev.kpssos.platform.learning.store.ShadowCursorStore;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.UUID;

/**
 * W7-K — one reconciliation run (WAVE7_EXECUTION_BRIEF §4 W7-K). Ids, keys, codes and digests only: no legacy text or
 * row value ever enters a report.
 *
 * <p>Overall verdict: {@code NO_COMPARABLE_LEARNERS} whenever {@code compared = 0} (whatever the other counts; never
 * CLEAN); else {@code MISMATCH} when any compared learner has a finding; else {@code INCIDENT} when any learner's stream
 * is halted by an incident or any global finding exists (D-W7-F-incident-2); else {@code LAGGING} when any learner stayed
 * LAGGING; else {@code CLEAN}. {@code NOT_COMPARED} learners are informational in Wave 7 and never in the CLEAN count;
 * {@code BLOCKED_MAPPING} learners are CLEAN for the mapping-independent checks and their concept section is reported
 * {@code BLOCKED_MAPPING}, never PASS.
 *
 * <p>{@code INCIDENT} learners (a HALTED stream: it never catches up without a re-baseline, so it is never LAGGING and
 * never retried) are not compared and carry the halting incident as a {@code STREAM_HALTED} finding. Global findings are
 * the consumer-level incidents that name no learner ({@code learning_consumer_incident}: an invalid fact envelope with
 * neither a UUID {@code aggregateId} nor a UUID {@code payload.userId}); {@code globalFindingCount} is the total, {@code
 * globalFindings} the first {@value #MAX_GLOBAL_FINDINGS} in backbone order.
 */
public record LearningParityReport(
    Verdict verdict,
    int legacyLearners,
    int compared,
    SortedMap<NotComparedReason, Integer> notCompared,
    int lagging,
    int mismatched,
    int blockedMapping,
    int incidents,
    int globalFindingCount,
    List<GlobalFinding> globalFindings,
    ConceptSectionStatus conceptSection,
    List<LearnerResult> learners,
    Profile profile) {

  /** The report schema id (the artifact's {@code schema} field). */
  public static final String SCHEMA = "kpss.learning-parity-report.v1";

  /** The cap on the listed global findings (the count is always exact). */
  public static final int MAX_GLOBAL_FINDINGS = 1000;

  public enum Verdict {
    CLEAN,
    MISMATCH,
    /** No mismatch, but a learner stream is halted by an incident or a global finding exists (D-W7-F-incident-2). */
    INCIDENT,
    LAGGING,
    NO_COMPARABLE_LEARNERS
  }

  public enum LearnerStatus {
    CLEAN,
    MISMATCH,
    BLOCKED_MAPPING,
    LAGGING,
    NOT_COMPARED,
    /** The learner's stream is HALTED by an incident: not compared, never retried, never CLEAN (D-W7-F-incident-2). */
    INCIDENT
  }

  /** Why a legacy learner was not compared (from its latest checkpoint, or its absence). */
  public enum NotComparedReason {
    NO_BASELINE,
    ELIGIBILITY_NOT_ESTABLISHED,
    INELIGIBLE,
    INTEGRITY_VIOLATION,
    NO_CHECKPOINT,
    /** The latest checkpoint is still {@code in_progress} (a backfill is running for the learner). */
    BACKFILL_IN_PROGRESS
  }

  /**
   * The run's data profile, recorded in the artifact and in the {@code learning_parity_report.summary} row ({@code
   * profile}) so a reader of recorded rows can tell a synthetic-fixture run from a real-data run.
   */
  public enum Profile {
    /** Readiness accepts no {@code synthetic} catalog label: the only profile whose CLEAN speaks for real data. */
    REAL_DATA,
    /**
     * The T9 test profile ({@code --test-profile}): readiness may accept a {@code synthetic} catalog label (the W7-D2
     * fixtures). A CLEAN under this profile is never evidence about real data.
     */
    TEST_PROFILE
  }

  /** The concept section over the whole run. */
  public enum ConceptSectionStatus {
    /** READY for every compared learner with mapped topics and no concept finding. */
    CLEAN,
    /** At least one concept finding. */
    MISMATCH,
    /** Readiness was not READY for at least one compared learner (real data: W7-OWN-1, never PASS). */
    BLOCKED_MAPPING,
    /** No compared learner had a mapped topic. */
    NOT_APPLICABLE
  }

  /** The check a finding belongs to. */
  public enum Check {
    MIRROR_COUNT,
    MIRROR_ROW,
    REVIEW_SEQUENCE,
    EVIDENCE_MISSING,
    EVIDENCE_EXTRA,
    EVIDENCE_DIGEST,
    PROVENANCE,
    COMPLETION,
    MASTERY_EXACT,
    MASTERY_FORMULA,
    APPLIED_SEQUENCE,
    STREAM_HALTED,
    CONCEPT_ROWS_WITHOUT_READINESS,
    CONCEPT_RULE_REJECTED,
    GLK,
    GLK_CONTRIBUTORS,
    CONCEPT_PROGRESS,
    GSR_STATE,
    GSR_DUE_SET,
    SR_MERGE_AUDIT,
    PARTITION_IDENTITY;

    /** True iff the check is part of the concept section (mapping-dependent). */
    public boolean conceptSection() {
      return ordinal() >= CONCEPT_ROWS_WITHOUT_READINESS.ordinal();
    }
  }

  /** One drift: the check, the legacy ref / concept / date it concerns and a bounded code-only detail. */
  public record Finding(Check check, String ref, String detail) {
    public Finding {
      Objects.requireNonNull(check, "check");
      Objects.requireNonNull(ref, "ref");
      Objects.requireNonNull(detail, "detail");
    }

    Map<String, Object> toJson() {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("check", check.name());
      m.put("ref", ref);
      m.put("detail", detail);
      return m;
    }
  }

  /**
   * One run-level finding that belongs to no learner (D-W7-F-incident-2): a consumer-level incident. Ids, codes and
   * digests only.
   *
   * @param kind the consumer incident kind ({@code INVALID_ENVELOPE})
   * @param ref {@code backbone:<event id>} of the backbone row
   * @param detail {@code appendXid=<xid> eventType=<type|null> payloadDigest=<sha256|null> incident=<id>}
   */
  public record GlobalFinding(String kind, String ref, String detail) {
    public GlobalFinding {
      Objects.requireNonNull(kind, "kind");
      Objects.requireNonNull(ref, "ref");
      Objects.requireNonNull(detail, "detail");
    }

    Map<String, Object> toJson() {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("kind", kind);
      m.put("ref", ref);
      m.put("detail", detail);
      return m;
    }
  }

  /**
   * One legacy learner's result.
   *
   * @param conceptStatus {@code READY} / {@code NO_MAPPED_TOPICS} / {@code BLOCKED_MAPPING:<reason>}, or null when not
   *     compared
   * @param datasetChecksums per dataset (db value): the legacy per-user checksum, or empty when not compared
   * @param formulaChecked topics whose mastery was formula-checked (T20 check 2)
   * @param formulaNotApplicable topics counted {@code FORMULA_NOT_APPLICABLE}
   */
  public record LearnerResult(
      UUID userId,
      LearnerStatus status,
      NotComparedReason notComparedReason,
      List<Finding> findings,
      String conceptStatus,
      SortedMap<String, String> datasetChecksums,
      int formulaChecked,
      int formulaNotApplicable,
      int unrepresentableSrContributors) {
    public LearnerResult {
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(status, "status");
      if ((status == LearnerStatus.NOT_COMPARED) != (notComparedReason != null)) {
        throw new IllegalArgumentException("a reason is present iff the learner was not compared");
      }
      findings = List.copyOf(findings);
      if ((status == LearnerStatus.MISMATCH || status == LearnerStatus.INCIDENT) != !findings.isEmpty()) {
        throw new IllegalArgumentException("MISMATCH or INCIDENT iff at least one finding");
      }
      datasetChecksums = new TreeMap<>(datasetChecksums);
    }

    Map<String, Object> toJson(int maxFindings) {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("userId", userId.toString());
      m.put("status", status.name());
      m.put("notComparedReason", notComparedReason == null ? null : notComparedReason.name());
      List<Object> f = new ArrayList<>();
      for (int i = 0; i < findings.size() && i < maxFindings; i++) f.add(findings.get(i).toJson());
      m.put("findings", f);
      m.put("findingCount", findings.size());
      m.put("conceptStatus", conceptStatus);
      m.put("datasetChecksums", new TreeMap<String, Object>(datasetChecksums));
      m.put("formulaChecked", formulaChecked);
      m.put("formulaNotApplicable", formulaNotApplicable);
      m.put("unrepresentableSrContributors", unrepresentableSrContributors);
      return m;
    }
  }

  public LearningParityReport {
    Objects.requireNonNull(verdict, "verdict");
    notCompared = new TreeMap<>(notCompared);
    Objects.requireNonNull(conceptSection, "conceptSection");
    learners = List.copyOf(learners);
    globalFindings = List.copyOf(globalFindings);
    Objects.requireNonNull(profile, "profile");
    if ((verdict == Verdict.NO_COMPARABLE_LEARNERS) != (compared == 0)) {
      throw new IllegalArgumentException("NO_COMPARABLE_LEARNERS iff zero learners were compared");
    }
    if (globalFindingCount < globalFindings.size() || globalFindings.size() > MAX_GLOBAL_FINDINGS) {
      throw new IllegalArgumentException("the global finding count covers every listed finding, at most " + MAX_GLOBAL_FINDINGS + " listed");
    }
    if (verdict == Verdict.CLEAN && (mismatched > 0 || lagging > 0 || incidents > 0 || globalFindingCount > 0)) {
      throw new IllegalArgumentException("a CLEAN run has no mismatched, lagging or incident learner and no global finding");
    }
  }

  /** Assembles the report and its verdict from per-learner results (no global finding). */
  public static LearningParityReport of(List<LearnerResult> learners, Profile profile) {
    return of(learners, List.of(), 0, profile);
  }

  /**
   * Assembles the report and its verdict from per-learner results and the run's global findings.
   *
   * @param globalFindingCount the total number of global findings ({@code >= globalFindings.size()})
   */
  public static LearningParityReport of(
      List<LearnerResult> learners, List<GlobalFinding> globalFindings, int globalFindingCount, Profile profile) {
    int compared = 0;
    int incidents = 0;
    int lagging = 0;
    int mismatched = 0;
    int blocked = 0;
    boolean conceptMismatch = false;
    boolean conceptReady = false;
    boolean sectionBlocked = false;
    Map<NotComparedReason, Integer> notCompared = new EnumMap<>(NotComparedReason.class);
    for (LearnerResult r : learners) {
      switch (r.status()) {
        case NOT_COMPARED -> notCompared.merge(r.notComparedReason(), 1, Integer::sum);
        case LAGGING -> lagging++;
        case INCIDENT -> incidents++;
        case MISMATCH -> {
          compared++;
          mismatched++;
        }
        case BLOCKED_MAPPING -> {
          compared++;
          blocked++;
        }
        case CLEAN -> compared++;
      }
      if (r.findings().stream().anyMatch(f -> f.check().conceptSection())) conceptMismatch = true;
      if ("READY".equals(r.conceptStatus())) conceptReady = true;
      if (r.conceptStatus() != null && r.conceptStatus().startsWith("BLOCKED_MAPPING")) sectionBlocked = true;
    }
    Verdict verdict;
    if (compared == 0) {
      verdict = Verdict.NO_COMPARABLE_LEARNERS;
    } else if (mismatched > 0) {
      verdict = Verdict.MISMATCH;
    } else if (incidents > 0 || globalFindingCount > 0) {
      verdict = Verdict.INCIDENT;
    } else if (lagging > 0) {
      verdict = Verdict.LAGGING;
    } else {
      verdict = Verdict.CLEAN;
    }
    ConceptSectionStatus section =
        conceptMismatch
            ? ConceptSectionStatus.MISMATCH
            : sectionBlocked ? ConceptSectionStatus.BLOCKED_MAPPING : conceptReady ? ConceptSectionStatus.CLEAN : ConceptSectionStatus.NOT_APPLICABLE;
    TreeMap<NotComparedReason, Integer> sorted = new TreeMap<>(notCompared);
    return new LearningParityReport(
        verdict, learners.size(), compared, sorted, lagging, mismatched, blocked, incidents, globalFindingCount, globalFindings, section, learners,
        profile);
  }

  /** Total not-compared learners. */
  public int notComparedCount() {
    return notCompared.values().stream().mapToInt(Integer::intValue).sum();
  }

  /** True iff the run is CLEAN. */
  public boolean clean() {
    return verdict == Verdict.CLEAN;
  }

  /** The full deterministic report (canonical JSON text). */
  public String toJson() {
    return ParityDigests.json(summary(Integer.MAX_VALUE, Integer.MAX_VALUE));
  }

  /**
   * The bounded summary recorded in {@code learning_parity_report.summary} (V019 caps it at 256 KiB): the counts and at
   * most {@code maxLearners} learner entries (non-CLEAN first); the full report is referenced by its SHA-256.
   */
  public Map<String, Object> summary(int maxLearners, int maxFindingsPerLearner) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("schema", SCHEMA);
    m.put("profile", profile.name());
    m.put("verdict", verdict.name());
    m.put("legacyLearners", legacyLearners);
    m.put("compared", compared);
    Map<String, Object> nc = new TreeMap<>();
    for (Map.Entry<NotComparedReason, Integer> e : notCompared.entrySet()) nc.put(e.getKey().name(), e.getValue());
    m.put("notCompared", nc);
    m.put("lagging", lagging);
    m.put("mismatched", mismatched);
    m.put("blockedMapping", blockedMapping);
    m.put("incident", incidents);
    m.put("globalFindingCount", globalFindingCount);
    List<Object> global = new ArrayList<>();
    for (int i = 0; i < globalFindings.size() && i < maxLearners; i++) global.add(globalFindings.get(i).toJson());
    m.put("globalFindings", global);
    m.put("conceptSection", conceptSection.name());
    List<LearnerResult> ordered = new ArrayList<>(learners);
    ordered.sort((a, b) -> {
      int ca = a.status() == LearnerStatus.CLEAN ? 1 : 0;
      int cb = b.status() == LearnerStatus.CLEAN ? 1 : 0;
      return ca != cb ? Integer.compare(ca, cb) : a.userId().toString().compareTo(b.userId().toString());
    });
    List<Object> list = new ArrayList<>();
    for (int i = 0; i < ordered.size() && i < maxLearners; i++) list.add(ordered.get(i).toJson(maxFindingsPerLearner));
    m.put("learners", list);
    m.put("learnersTruncated", ordered.size() > maxLearners);
    return m;
  }

  /**
   * The {@code learning_parity_report} row (DRIFT covers MISMATCH, INCIDENT and LAGGING; never CLEAN over zero compared).
   * The drift count is mismatched + lagging + incident learners + global findings.
   */
  public ShadowCursorStore.ParityReport toParityReportRow(int maxSummaryLearners) {
    String full = toJson();
    ShadowCursorStore.ParityVerdict v =
        switch (verdict) {
          case CLEAN -> ShadowCursorStore.ParityVerdict.CLEAN;
          case NO_COMPARABLE_LEARNERS -> ShadowCursorStore.ParityVerdict.NO_COMPARABLE_LEARNERS;
          case MISMATCH, INCIDENT, LAGGING -> ShadowCursorStore.ParityVerdict.DRIFT;
        };
    int drift = v == ShadowCursorStore.ParityVerdict.DRIFT ? mismatched + lagging + incidents + globalFindingCount : 0;
    return new ShadowCursorStore.ParityReport(
        v, compared, notComparedCount(), drift, ParityDigests.json(summary(maxSummaryLearners, 10)), ParityDigests.sha256(full));
  }
}
