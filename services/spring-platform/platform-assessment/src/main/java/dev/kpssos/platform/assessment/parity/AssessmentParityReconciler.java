package dev.kpssos.platform.assessment.parity;

import dev.kpssos.platform.assessment.backfill.BaselineAttribution;
import dev.kpssos.platform.assessment.backfill.HistoricalBackfillService;
import dev.kpssos.platform.assessment.backfill.HistoricalBackfillStore;
import dev.kpssos.platform.assessment.backfill.HistoricalBaselinePage;
import dev.kpssos.platform.assessment.backfill.HistoricalBaselineSource;
import dev.kpssos.platform.assessment.backfill.HistoricalExamRecord;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultCanonical;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord.SubjectLine;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord.TopicLine;
import dev.kpssos.platform.assessment.domain.scoring.ScoringRule;
import dev.kpssos.platform.assessment.domain.trend.SubjectTrend;
import dev.kpssos.platform.assessment.domain.trend.TrendEvaluation;
import dev.kpssos.platform.assessment.domain.trend.TrendRuleV1;
import dev.kpssos.platform.assessment.parity.AssessmentParityReport.Check;
import dev.kpssos.platform.assessment.parity.AssessmentParityReport.Finding;
import dev.kpssos.platform.assessment.parity.AssessmentParityReport.GradingCheck;
import dev.kpssos.platform.assessment.parity.AssessmentParityReport.LearnerResult;
import dev.kpssos.platform.assessment.parity.AssessmentParityReport.LearnerStatus;
import dev.kpssos.platform.assessment.parity.AssessmentParityStore.StoredBaselineResult;
import dev.kpssos.platform.assessment.parity.GradingParitySource.GradingFixtureAttempt;
import dev.kpssos.platform.assessment.parity.GradingParitySource.GradingOutcome;
import dev.kpssos.platform.assessment.parity.GradingParitySource.PinnedLookup;
import dev.kpssos.platform.assessment.trend.TrendInputProjection;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

/**
 * W9-R — the Assessment §M33 parity reconciler (WAVE9_EXECUTION_BRIEF §4 W9-R).
 *
 * <p>Reconciles any enabled combination of:
 *
 * <ul>
 *   <li>{@code historical}: H's imported {@code MIGRATION_BASELINE} users vs fresh baseline pages from {@link
 *       HistoricalBaselineSource} — user accounting ({@code comparedUsers + skippedIneligibleUsers == sourceUsers}),
 *       watermarks, provenance, total counts, per-type counts, and per-record T7 {@code sha256(JCS(record))} hashes;
 *   <li>{@code trend}: {@link TrendInputProjection} over stored results vs {@link TrendRuleV1} over the baseline pages
 *       (and optionally vs {@link LegacyTrendSource} {@code /v1/internal/exams/trend-inputs}); any tie touching ranks
 *       1..3 is {@code AMBIGUOUS} (C9, never {@code CLEAN});
 *   <li>{@code grading}: {@link GradingParitySource} over W9-L's frozen grading fixtures using W9-D's {@code Grader} +
 *       {@code ScoringRule}.
 * </ul>
 */
public final class AssessmentParityReconciler {

  public record Options(
      String runKey,
      int pageSize,
      boolean historical,
      boolean grading,
      boolean trend,
      BaselineAttribution attribution,
      ScoringRule scoringRule) {

    public Options {
      if (!historical && !grading && !trend) {
        throw new IllegalArgumentException("at least one check (--historical, --grading, --trend) must be enabled");
      }
      if (historical) {
        if (runKey == null || runKey.isBlank() || runKey.length() > HistoricalBackfillService.MAX_RUN_KEY_LENGTH) {
          throw new IllegalArgumentException("runKey of 1.." + HistoricalBackfillService.MAX_RUN_KEY_LENGTH + " characters is required");
        }
        if (pageSize < 1 || pageSize > HistoricalBaselinePage.MAX_USERS) {
          throw new IllegalArgumentException("pageSize must be 1.." + HistoricalBaselinePage.MAX_USERS);
        }
      } else if (trend) {
        if (pageSize < 1 || pageSize > HistoricalBaselinePage.MAX_USERS) {
          throw new IllegalArgumentException("pageSize must be 1.." + HistoricalBaselinePage.MAX_USERS);
        }
      }
      if (grading) {
        Objects.requireNonNull(scoringRule, "scoringRule");
      }
    }
  }

  private final HistoricalBaselineSource baselineSource;
  private final AssessmentParityStore store;
  private final TrendInputProjection trendProjection;
  private final LegacyTrendSource legacyTrendSource;
  private final List<GradingFixtureAttempt> gradingFixtures;
  private final PinnedLookup pinnedLookup;
  private final TrendRuleV1 trendRule;
  private final Options options;

  public AssessmentParityReconciler(
      HistoricalBaselineSource baselineSource,
      AssessmentParityStore store,
      TrendInputProjection trendProjection,
      LegacyTrendSource legacyTrendSource,
      List<GradingFixtureAttempt> gradingFixtures,
      PinnedLookup pinnedLookup,
      Options options) {
    this.options = Objects.requireNonNull(options, "options");
    this.baselineSource = (options.historical() || options.trend()) ? Objects.requireNonNull(baselineSource, "baselineSource") : baselineSource;
    this.store = (options.historical() || options.trend()) ? Objects.requireNonNull(store, "store") : store;
    this.trendProjection = options.trend() ? Objects.requireNonNull(trendProjection, "trendProjection") : trendProjection;
    this.legacyTrendSource = legacyTrendSource;
    this.gradingFixtures = options.grading() ? List.copyOf(Objects.requireNonNull(gradingFixtures, "gradingFixtures")) : List.of();
    this.pinnedLookup = options.grading() ? Objects.requireNonNull(pinnedLookup, "pinnedLookup") : pinnedLookup;
    this.trendRule = TrendRuleV1.standard();
  }

  /** Runs all enabled parity checks and returns the immutable report. */
  public AssessmentParityReport run() {
    List<Finding> globalFindings = new ArrayList<>();
    List<LearnerResult> learnerResults = new ArrayList<>();
    int sourceUsers = 0;
    int comparedUsers = 0;
    int skippedIneligibleUsers = 0;
    int skippedExams = 0;
    int unaccountedUsers = 0;

    if (options.historical() || options.trend()) {
      List<HistoricalBaselinePage.User> baselineUsers = fetchAllUsers();
      sourceUsers = baselineUsers.size();

      Optional<HistoricalBackfillStore.Checkpoint> checkpoint =
          options.runKey() == null ? Optional.empty() : store.checkpoint(options.runKey());
      Map<UUID, Long> importedWatermarks = store.importedUserWatermarks();
      Set<UUID> baselineResultUsers = store.baselineResultUsers();

      boolean backfillStarted = checkpoint.isPresent() || !importedWatermarks.isEmpty() || !baselineResultUsers.isEmpty();
      if (!backfillStarted) {
        for (HistoricalBaselinePage.User u : baselineUsers) {
          learnerResults.add(
              new LearnerResult(
                  u.userId(),
                  LearnerStatus.NOT_BACKFILLED,
                  u.watermark(),
                  null,
                  u.exams().size(),
                  0,
                  typeCounts(u.exams()),
                  Map.of(),
                  0,
                  List.of(),
                  List.of(),
                  List.of()));
        }
      } else {
        Set<UUID> sourceUserIds = new TreeSet<>(Comparator.comparing(UUID::toString));
        for (HistoricalBaselinePage.User u : baselineUsers) sourceUserIds.add(u.userId());

        for (UUID resultUser : baselineResultUsers) {
          if (!importedWatermarks.containsKey(resultUser)) {
            globalFindings.add(new Finding(Check.ACCOUNTING, "MISSING_USER_WATERMARK", "user:" + resultUser));
          }
        }
        for (UUID importedUser : importedWatermarks.keySet()) {
          if (!sourceUserIds.contains(importedUser)) {
            globalFindings.add(new Finding(Check.ACCOUNTING, "EXTRA_SPRING_USER", "user:" + importedUser));
          }
        }

        List<HistoricalBaselinePage.User> notImported = new ArrayList<>();
        for (HistoricalBaselinePage.User u : baselineUsers) {
          if (importedWatermarks.containsKey(u.userId())) {
            comparedUsers++;
            learnerResults.add(reconcileImportedUser(u, importedWatermarks.get(u.userId())));
          } else {
            notImported.add(u);
          }
        }

        if (checkpoint.isPresent()) {
          long rawSkipped = checkpoint.get().skippedIneligible();
          if (rawSkipped > Integer.MAX_VALUE) {
            throw new IllegalStateException("skippedIneligible exceeds integer range");
          }
          skippedIneligibleUsers = (int) rawSkipped;
          if (skippedIneligibleUsers == notImported.size()) {
            for (HistoricalBaselinePage.User u : notImported) {
              skippedExams += u.exams().size();
              learnerResults.add(skippedUser(u));
            }
          } else {
            unaccountedUsers = Math.abs(sourceUsers - comparedUsers - skippedIneligibleUsers);
            globalFindings.add(
                new Finding(
                    Check.ACCOUNTING,
                    "UNACCOUNTED_USERS",
                    "source=" + sourceUsers + ",compared=" + comparedUsers + ",skipped=" + skippedIneligibleUsers));
            for (HistoricalBaselinePage.User u : notImported) {
              learnerResults.add(notBackfilledUser(u));
            }
          }
        } else {
          unaccountedUsers = notImported.size();
          if (unaccountedUsers > 0) {
            globalFindings.add(
                new Finding(
                    Check.ACCOUNTING,
                    "UNACCOUNTED_USERS",
                    "source=" + sourceUsers + ",compared=" + comparedUsers + ",checkpoint=absent"));
          }
          for (HistoricalBaselinePage.User u : notImported) {
            learnerResults.add(notBackfilledUser(u));
          }
        }
      }
      learnerResults.sort(Comparator.comparing(l -> l.userId().toString()));
    }

    GradingCheck gradingCheck = null;
    if (options.grading()) {
      GradingOutcome outcome = GradingParitySource.evaluate(gradingFixtures, pinnedLookup, options.scoringRule());
      gradingCheck = new GradingCheck(outcome.checked(), outcome.passed(), outcome.mismatches(), outcome.findings());
    }

    return AssessmentParityReport.of(
        options.runKey(),
        options.historical(),
        options.grading(),
        options.trend(),
        sourceUsers,
        comparedUsers,
        skippedIneligibleUsers,
        skippedExams,
        unaccountedUsers,
        learnerResults,
        globalFindings,
        gradingCheck);
  }

  private List<HistoricalBaselinePage.User> fetchAllUsers() {
    List<HistoricalBaselinePage.User> all = new ArrayList<>();
    UUID after = null;
    while (true) {
      HistoricalBaselinePage page = Objects.requireNonNull(baselineSource.fetchPage(after, options.pageSize()), "baseline page");
      List<HistoricalBaselinePage.User> users = page.users();
      if (users.isEmpty()) {
        if (page.nextAfterUserId() != null) {
          throw new IllegalStateException("empty baseline page carries a cursor");
        }
        break;
      }
      if (after != null && users.get(0).userId().toString().compareTo(after.toString()) <= 0) {
        throw new IllegalStateException("baseline page is not strictly after cursor");
      }
      all.addAll(users);
      after = page.nextAfterUserId();
      if (after == null) break;
    }
    return all;
  }

  private LearnerResult reconcileImportedUser(HistoricalBaselinePage.User legacyUser, Long storedWatermark) {
    UUID userId = legacyUser.userId();
    List<Finding> findings = new ArrayList<>();
    Map<String, Integer> legacyTypes = typeCounts(legacyUser.exams());
    Map<String, Integer> springTypes = Map.of();
    int springCount = 0;
    int hashesMatched = 0;

    if (options.historical()) {
      if (storedWatermark == null || storedWatermark != legacyUser.watermark()) {
        findings.add(new Finding(Check.HISTORICAL_WATERMARK, "WATERMARK_MISMATCH", "user:" + userId));
      }
      List<StoredBaselineResult> springResults = store.baselineResultsOf(userId);
      springCount = springResults.size();
      springTypes = springTypeCounts(springResults);

      if (legacyUser.exams().size() != springCount) {
        findings.add(new Finding(Check.HISTORICAL_COUNT, "RESULT_COUNT_MISMATCH", "user:" + userId));
      }
      TreeSet<String> allTypes = new TreeSet<>(legacyTypes.keySet());
      allTypes.addAll(springTypes.keySet());
      for (String type : allTypes) {
        if (!Objects.equals(legacyTypes.getOrDefault(type, 0), springTypes.getOrDefault(type, 0))) {
          findings.add(new Finding(Check.HISTORICAL_COUNT, "TYPE_COUNT_MISMATCH", "user:" + userId + ":type:" + type));
        }
      }

      Map<UUID, String> expectedHashes = new LinkedHashMap<>();
      for (HistoricalExamRecord exam : legacyUser.exams()) {
        expectedHashes.put(exam.id(), HistoricalResultCanonical.hash(toCanonicalRecord(exam)));
      }
      Map<UUID, StoredBaselineResult> byId = new LinkedHashMap<>();
      for (StoredBaselineResult s : springResults) {
        UUID id = s.record().id();
        byId.put(id, s);
        if (s.attemptId() != null || s.migratedAt() == null) {
          findings.add(new Finding(Check.HISTORICAL_PROVENANCE, "PROVENANCE_MISMATCH", "exam:" + id));
        }
        if (options.attribution() != null) {
          if (!options.attribution().examVersionId().equals(s.examVersionId())
              || !options.attribution().preparationId(userId).equals(s.preparationId())) {
            findings.add(new Finding(Check.HISTORICAL_PROVENANCE, "ATTRIBUTION_MISMATCH", "exam:" + id));
          }
        }
        if (storedWatermark != null && s.sourceWatermark() != storedWatermark) {
          findings.add(new Finding(Check.HISTORICAL_WATERMARK, "RESULT_WATERMARK_MISMATCH", "exam:" + id));
        }
      }

      TreeSet<UUID> allExamIds = new TreeSet<>(Comparator.comparing(UUID::toString));
      allExamIds.addAll(expectedHashes.keySet());
      allExamIds.addAll(byId.keySet());
      for (UUID examId : allExamIds) {
        String expectedHash = expectedHashes.get(examId);
        StoredBaselineResult actual = byId.get(examId);
        if (expectedHash == null) {
          findings.add(new Finding(Check.HISTORICAL_HASH, "RECORD_EXTRA_IN_SPRING", "exam:" + examId));
        } else if (actual == null) {
          findings.add(new Finding(Check.HISTORICAL_HASH, "RECORD_MISSING_IN_SPRING", "exam:" + examId));
        } else {
          String actualHash = HistoricalResultCanonical.hash(actual.record());
          if (!expectedHash.equals(actualHash)) {
            findings.add(new Finding(Check.HISTORICAL_HASH, "RECORD_HASH_MISMATCH", "exam:" + examId));
          } else {
            hashesMatched++;
          }
        }
      }
    }

    List<SubjectTrend> trendSubjects = List.of();
    List<String> ambiguousSubjectIds = List.of();
    if (options.trend()) {
      TrendEvaluation springTrend = trendProjection.project(userId);
      TrendEvaluation expectedTrend = LegacyTrendSource.evaluateBaselineUser(legacyUser, trendRule);
      trendSubjects = springTrend.subjects();
      TreeSet<String> ambiguous = new TreeSet<>(springTrend.ambiguousSubjectIds());
      ambiguous.addAll(expectedTrend.ambiguousSubjectIds());
      ambiguousSubjectIds = List.copyOf(ambiguous);

      if (!springTrend.ambiguousSubjectIds().equals(expectedTrend.ambiguousSubjectIds())) {
        findings.add(new Finding(Check.TREND, "TREND_AMBIGUITY_MISMATCH", "user:" + userId));
      }
      compareSubjectTrends(userId, expectedTrend.subjects(), springTrend.subjects(), "TREND_PROJECTION_MISMATCH", findings);
      if (legacyTrendSource != null && !springTrend.ambiguous() && !expectedTrend.ambiguous()) {
        List<SubjectTrend> liveLegacy = legacyTrendSource.fetchTrendInputs(userId);
        compareSubjectTrends(userId, liveLegacy, springTrend.subjects(), "LEGACY_TREND_MISMATCH", findings);
      }
    }

    LearnerStatus status =
        !findings.isEmpty()
            ? LearnerStatus.DRIFT
            : !ambiguousSubjectIds.isEmpty() ? LearnerStatus.AMBIGUOUS : LearnerStatus.CLEAN;
    return new LearnerResult(
        userId,
        status,
        legacyUser.watermark(),
        storedWatermark,
        legacyUser.exams().size(),
        springCount,
        legacyTypes,
        springTypes,
        hashesMatched,
        trendSubjects,
        ambiguousSubjectIds,
        findings);
  }

  private static void compareSubjectTrends(
      UUID userId,
      List<SubjectTrend> expected,
      List<SubjectTrend> actual,
      String code,
      List<Finding> findings) {
    Map<String, SubjectTrend> expMap = new TreeMap<>();
    for (SubjectTrend s : expected) expMap.put(s.subjectId(), s);
    Map<String, SubjectTrend> actMap = new TreeMap<>();
    for (SubjectTrend s : actual) actMap.put(s.subjectId(), s);
    TreeSet<String> all = new TreeSet<>(expMap.keySet());
    all.addAll(actMap.keySet());
    for (String subjectId : all) {
      SubjectTrend e = expMap.get(subjectId);
      SubjectTrend a = actMap.get(subjectId);
      if (e == null || a == null || !trendsEqual(e, a)) {
        findings.add(new Finding(Check.TREND, code, "user:" + userId + ":subject:" + subjectId));
      }
    }
  }

  private static boolean trendsEqual(SubjectTrend a, SubjectTrend b) {
    if (!a.subjectId().equals(b.subjectId()) || !a.latestExamId().equals(b.latestExamId())) return false;
    if (a.lastThreeNetsChronological().size() != b.lastThreeNetsChronological().size()) return false;
    for (int i = 0; i < a.lastThreeNetsChronological().size(); i++) {
      if (a.lastThreeNetsChronological().get(i).compareTo(b.lastThreeNetsChronological().get(i)) != 0) return false;
    }
    return true;
  }

  private static LearnerResult skippedUser(HistoricalBaselinePage.User u) {
    return new LearnerResult(
        u.userId(),
        LearnerStatus.SKIPPED_INELIGIBLE,
        u.watermark(),
        null,
        u.exams().size(),
        0,
        typeCounts(u.exams()),
        Map.of(),
        0,
        List.of(),
        List.of(),
        List.of());
  }

  private static LearnerResult notBackfilledUser(HistoricalBaselinePage.User u) {
    return new LearnerResult(
        u.userId(),
        LearnerStatus.NOT_BACKFILLED,
        u.watermark(),
        null,
        u.exams().size(),
        0,
        typeCounts(u.exams()),
        Map.of(),
        0,
        List.of(),
        List.of(),
        List.of());
  }

  public static HistoricalResultRecord toCanonicalRecord(HistoricalExamRecord e) {
    List<SubjectLine> subjects = new ArrayList<>(e.subjects().size());
    for (HistoricalExamRecord.SubjectResult s : e.subjects()) {
      subjects.add(new SubjectLine(s.subjectId(), s.correct(), s.wrong(), s.blank(), s.net()));
    }
    List<TopicLine> topics = new ArrayList<>(e.topics().size());
    for (HistoricalExamRecord.TopicResult t : e.topics()) {
      topics.add(new TopicLine(t.topicId(), t.correctCount(), t.wrongCount(), t.blankCount()));
    }
    return new HistoricalResultRecord(
        e.id(),
        e.userId(),
        e.date(),
        e.name(),
        e.publisher(),
        e.note(),
        e.type(),
        e.durationMin(),
        e.totalQuestions(),
        e.createdAt(),
        e.updatedAt(),
        subjects,
        topics);
  }

  private static Map<String, Integer> typeCounts(List<HistoricalExamRecord> exams) {
    Map<String, Integer> counts = new TreeMap<>();
    for (HistoricalExamRecord e : exams) counts.merge(e.type(), 1, Integer::sum);
    return counts;
  }

  private static Map<String, Integer> springTypeCounts(List<StoredBaselineResult> results) {
    Map<String, Integer> counts = new TreeMap<>();
    for (StoredBaselineResult r : results) counts.merge(r.record().type(), 1, Integer::sum);
    return counts;
  }
}
