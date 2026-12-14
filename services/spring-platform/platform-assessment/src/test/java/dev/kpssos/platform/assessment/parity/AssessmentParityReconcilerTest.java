package dev.kpssos.platform.assessment.parity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.assessment.backfill.BaselineAttribution;
import dev.kpssos.platform.assessment.backfill.HistoricalBackfillStore.Checkpoint;
import dev.kpssos.platform.assessment.backfill.HistoricalBaselinePage;
import dev.kpssos.platform.assessment.backfill.HistoricalBaselineSource;
import dev.kpssos.platform.assessment.backfill.HistoricalExamRecord;
import dev.kpssos.platform.assessment.domain.W9dFixtures;
import dev.kpssos.platform.assessment.domain.W9dFixtures.SeedExam;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultCanonical;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord;
import dev.kpssos.platform.assessment.domain.scoring.ScoringRule;
import dev.kpssos.platform.assessment.domain.trend.TrendCandidate;
import dev.kpssos.platform.assessment.parity.AssessmentParityReport.Check;
import dev.kpssos.platform.assessment.parity.AssessmentParityReport.LearnerStatus;
import dev.kpssos.platform.assessment.parity.AssessmentParityReport.Verdict;
import dev.kpssos.platform.assessment.parity.AssessmentParityStore.StoredBaselineResult;
import dev.kpssos.platform.assessment.parity.GradingParitySource.GradingFixtureAttempt;
import dev.kpssos.platform.assessment.parity.GradingParitySource.PinnedQuestionEntry;
import dev.kpssos.platform.assessment.trend.TrendInputProjection;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * W9-R {@code AssessmentParityReconcilerTest} (WAVE9_EXECUTION_BRIEF §4 W9-R): pure fakes tests + golden checks
 * against W9-L's frozen seed, hashes, and grading fixtures.
 */
class AssessmentParityReconcilerTest {

  private static final UUID U1 = UUID.fromString("9a000000-0000-4000-8000-000000000001");
  private static final UUID U2 = UUID.fromString("9a000000-0000-4000-8000-000000000002");
  private static final UUID U3 = UUID.fromString("9a000000-0000-4000-8000-000000000003");
  private static final UUID SKIPPED_USER = UUID.fromString("9a000000-0000-4000-8000-000000000009");
  private static final UUID TIE_EXAM = UUID.fromString("9e000000-0001-4000-8000-000000000003");
  private static final UUID EXAM_VERSION = UUID.fromString("c82f749e-1497-3b9b-b450-a541160f4f3f");
  private static final BaselineAttribution ATTRIBUTION =
      new BaselineAttribution(EXAM_VERSION, u -> new UUID(0x9900000000004000L, u.getLeastSignificantBits()));
  private static final Instant MIGRATED_AT = Instant.parse("2026-11-20T00:00:00.000000Z");

  @TempDir Path tmp;

  @Test
  void seedReconciliationCleanWithTieResolvedAndSkippedUserAccounted(@TempDir Path outDir) throws Exception {
    FakeEnv env = seedEnv(true, true);
    AssessmentParityReport report = env.reconciler(true, true, true).run();

    assertThat(report.verdict()).isEqualTo(Verdict.CLEAN);
    assertThat(report.sourceUsers()).isEqualTo(4);
    assertThat(report.comparedUsers()).isEqualTo(3);
    assertThat(report.skippedIneligibleUsers()).isEqualTo(1);
    assertThat(report.skippedExams()).isEqualTo(1);
    assertThat(report.unaccountedUsers()).isZero();
    assertThat(report.driftedUsers()).isZero();
    assertThat(report.ambiguousUsers()).isZero();
    assertThat(report.grading().checked()).isEqualTo(24);
    assertThat(report.grading().passed()).isEqualTo(24);
    assertThat(report.grading().mismatches()).isZero();

    assertThat(report.learners())
        .filteredOn(l -> l.userId().equals(SKIPPED_USER))
        .singleElement()
        .satisfies(l -> {
          assertThat(l.status()).isEqualTo(LearnerStatus.SKIPPED_INELIGIBLE);
          assertThat(l.compared()).isFalse();
          assertThat(l.findings()).isEmpty();
        });

    Path persisted = outDir.resolve("sub/parity-report.json");
    report.writeTo(persisted);
    assertThat(persisted).exists();
    assertThat(Files.readString(persisted)).isEqualTo(report.toJson());
  }

  @Test
  void tieInSeedIsReportedAsAmbiguousNeverClean() {
    FakeEnv env = seedEnv(false, false);
    AssessmentParityReport report = env.reconciler(true, false, true).run();

    assertThat(report.verdict()).isEqualTo(Verdict.AMBIGUOUS);
    assertThat(report.ambiguousUsers()).isEqualTo(1);
    assertThat(report.driftedUsers()).isZero();
    assertThat(report.learners())
        .filteredOn(l -> l.userId().equals(U1))
        .singleElement()
        .satisfies(l -> {
          assertThat(l.status()).isEqualTo(LearnerStatus.AMBIGUOUS);
          assertThat(l.ambiguousSubjectIds()).hasSize(5);
        });
  }

  @Test
  void onePlantedChangeProducesExactlyOneHashFinding() {
    FakeEnv env = seedEnv(true, false);
    List<StoredBaselineResult> u2Rows = env.store.results.get(U2);
    StoredBaselineResult first = u2Rows.get(0);
    HistoricalResultRecord mutated =
        new HistoricalResultRecord(
            first.record().id(),
            first.record().userId(),
            first.record().date(),
            first.record().name(),
            first.record().publisher(),
            first.record().note() == null ? "" : null, // planted null vs "" change
            first.record().type(),
            first.record().durationMin(),
            first.record().totalQuestions(),
            first.record().createdAt(),
            first.record().updatedAt(),
            first.record().subjects(),
            first.record().topics());
    u2Rows.set(0, new StoredBaselineResult(mutated, first.preparationId(), first.examVersionId(), first.attemptId(), first.sourceWatermark(), first.migratedAt()));

    AssessmentParityReport report = env.reconciler(true, false, false).run();
    assertThat(report.verdict()).isEqualTo(Verdict.DRIFT);
    assertThat(report.driftedUsers()).isEqualTo(1);
    assertThat(report.learners())
        .filteredOn(l -> l.userId().equals(U2))
        .singleElement()
        .satisfies(l -> {
          assertThat(l.findings()).hasSize(1);
          assertThat(l.findings().get(0).check()).isEqualTo(Check.HISTORICAL_HASH);
          assertThat(l.findings().get(0).code()).isEqualTo("RECORD_HASH_MISMATCH");
          assertThat(l.findings().get(0).ref()).isEqualTo("exam:" + first.record().id());
        });
  }

  @Test
  void missingRecordProducesCountFinding() {
    FakeEnv env = seedEnv(true, false);
    List<StoredBaselineResult> u1Rows = env.store.results.get(U1);
    UUID removed = u1Rows.remove(0).record().id();

    AssessmentParityReport report = env.reconciler(true, false, false).run();
    assertThat(report.verdict()).isEqualTo(Verdict.DRIFT);
    assertThat(report.learners())
        .filteredOn(l -> l.userId().equals(U1))
        .singleElement()
        .satisfies(l -> {
          assertThat(l.legacyExamCount()).isEqualTo(7);
          assertThat(l.springExamCount()).isEqualTo(6);
          assertThat(l.findings()).anyMatch(f -> f.check() == Check.HISTORICAL_COUNT && f.code().equals("RESULT_COUNT_MISMATCH"));
          assertThat(l.findings()).anyMatch(f -> f.check() == Check.HISTORICAL_HASH && f.code().equals("RECORD_MISSING_IN_SPRING") && f.ref().equals("exam:" + removed));
        });
  }

  @Test
  void zeroComparedUsersIsNeverCleanAndReportsNoComparableLearners() {
    // 1. No backfill ran
    FakeEnv unbackfilled = seedEnv(true, false);
    unbackfilled.store.checkpoint = null;
    unbackfilled.store.watermarks.clear();
    unbackfilled.store.results.clear();
    assertThat(unbackfilled.reconciler(true, false, true).run().verdict()).isEqualTo(Verdict.NO_COMPARABLE_LEARNERS);

    // 2. All baseline users skipped as ineligible
    FakeEnv allSkipped = seedEnv(true, true);
    allSkipped.baselineUsers.removeIf(u -> !u.userId().equals(SKIPPED_USER));
    allSkipped.store.watermarks.clear();
    allSkipped.store.results.clear();
    allSkipped.store.checkpoint = new Checkpoint(null, 1, 0, 1);
    AssessmentParityReport skippedReport = allSkipped.reconciler(true, false, false).run();
    assertThat(skippedReport.verdict()).isEqualTo(Verdict.NO_COMPARABLE_LEARNERS);
    assertThat(skippedReport.comparedUsers()).isZero();
    assertThat(skippedReport.skippedIneligibleUsers()).isEqualTo(1);
    assertThat(skippedReport.learners()).singleElement().satisfies(l -> assertThat(l.status()).isEqualTo(LearnerStatus.SKIPPED_INELIGIBLE));

    // 3. Empty baseline source
    FakeEnv empty = seedEnv(true, false);
    empty.baselineUsers.clear();
    empty.store.watermarks.clear();
    empty.store.results.clear();
    empty.store.checkpoint = new Checkpoint(null, 0, 0, 0);
    assertThat(empty.reconciler(true, false, false).run().verdict()).isEqualTo(Verdict.NO_COMPARABLE_LEARNERS);
  }

  @Test
  void unaccountedUserProducesAccountingFindingAndDrift() {
    FakeEnv env = seedEnv(true, true);
    // Checkpoint reports 0 skipped, even though SKIPPED_USER was not imported
    env.store.checkpoint = new Checkpoint(null, 1, 3, 0);

    AssessmentParityReport report = env.reconciler(true, false, false).run();
    assertThat(report.verdict()).isEqualTo(Verdict.DRIFT);
    assertThat(report.unaccountedUsers()).isEqualTo(1);
    assertThat(report.globalFindings()).anyMatch(f -> f.check() == Check.ACCOUNTING && f.code().equals("UNACCOUNTED_USERS"));
  }

  @Test
  void allSeedHashesMatchW9LFrozenHashesAndGradingDriftIsDetected() throws Exception {
    FakeEnv env = seedEnv(false, false);
    JsonNode frozenHashes = W9dFixtures.read(W9dFixtures.RECORD_HASHES);
    Map<String, String> expectedSha = new HashMap<>();
    for (JsonNode r : frozenHashes.path("records")) expectedSha.put(r.path("id").asText(), r.path("sha256").asText());

    int checked = 0;
    for (List<StoredBaselineResult> list : env.store.results.values()) {
      for (StoredBaselineResult r : list) {
        String id = r.record().id().toString();
        assertThat(HistoricalResultCanonical.hash(r.record())).isEqualTo(expectedSha.get(id));
        checked++;
      }
    }
    assertThat(checked).isEqualTo(frozenHashes.path("recordCount").asInt());

    // Mutate one grading key -> GRADING drift
    String firstId = env.pinned.keySet().iterator().next();
    PinnedQuestionEntry orig = env.pinned.get(firstId);
    UUID wrongOption = orig.optionIds().stream().filter(id -> !id.equals(orig.correctOptionId())).findFirst().orElseThrow();
    env.pinned.put(firstId, new PinnedQuestionEntry(orig.legacyItemId(), orig.questionVersionId(), orig.contentHash(), orig.subject(), orig.optionIds(), wrongOption));
    AssessmentParityReport gradingDrift = env.reconciler(false, true, false).run();
    assertThat(gradingDrift.verdict()).isEqualTo(Verdict.DRIFT);
    assertThat(gradingDrift.grading().mismatches()).isPositive();
    assertThat(gradingDrift.grading().findings()).anyMatch(f -> f.check() == Check.GRADING && f.code().equals("GRADING_FIXTURE_MISMATCH"));
  }

  // ---- Fake environment built from W9-L + W9-E frozen fixtures ----

  private static FakeEnv seedEnv(boolean resolveTie, boolean includeSkippedUser) {
    Map<UUID, List<HistoricalExamRecord>> byUser = new LinkedHashMap<>();
    byUser.put(U1, new ArrayList<>());
    byUser.put(U2, new ArrayList<>());
    byUser.put(U3, new ArrayList<>());
    for (SeedExam s : W9dFixtures.liveSeedExams()) {
      HistoricalResultRecord r = s.record();
      Instant createdAt = (resolveTie && r.id().equals(TIE_EXAM)) ? r.createdAt().minus(1, ChronoUnit.MICROS) : r.createdAt();
      List<HistoricalExamRecord.SubjectResult> subjects =
          r.subjects().stream()
              .map(sl -> new HistoricalExamRecord.SubjectResult(sl.subjectId(), sl.correct(), sl.wrong(), sl.blank(), sl.net()))
              .toList();
      List<HistoricalExamRecord.TopicResult> topics =
          r.topics().stream()
              .map(tl -> new HistoricalExamRecord.TopicResult(tl.topicId(), tl.correctCount(), tl.wrongCount(), tl.blankCount()))
              .toList();
      byUser
          .get(s.userId())
          .add(
              new HistoricalExamRecord(
                  r.id(), r.userId(), r.date(), r.name(), r.publisher(), r.type(), r.durationMin(), r.totalQuestions(), r.note(), createdAt,
                  r.updatedAt(), subjects, topics));
    }
    List<HistoricalBaselinePage.User> baselineUsers = new ArrayList<>();
    baselineUsers.add(new HistoricalBaselinePage.User(U1, 7L, byUser.get(U1)));
    baselineUsers.add(new HistoricalBaselinePage.User(U2, 5L, byUser.get(U2)));
    baselineUsers.add(new HistoricalBaselinePage.User(U3, 4L, byUser.get(U3)));

    FakeStore store = new FakeStore();
    for (HistoricalBaselinePage.User u : baselineUsers) {
      store.watermarks.put(u.userId(), u.watermark());
      List<StoredBaselineResult> stored = new ArrayList<>();
      for (HistoricalExamRecord e : u.exams()) {
        stored.add(
            new StoredBaselineResult(
                AssessmentParityReconciler.toCanonicalRecord(e),
                ATTRIBUTION.preparationId(u.userId()),
                ATTRIBUTION.examVersionId(),
                null,
                u.watermark(),
                MIGRATED_AT));
      }
      store.results.put(u.userId(), stored);
    }

    if (includeSkippedUser) {
      HistoricalExamRecord skippedExam =
          new HistoricalExamRecord(
              UUID.fromString("9e000000-0009-4000-8000-000000000001"),
              SKIPPED_USER,
              LocalDate.parse("2026-06-01"),
              "Skipped Exam",
              null,
              "genel_deneme",
              120,
              120,
              null,
              Instant.parse("2026-06-01T10:00:00.000000Z"),
              Instant.parse("2026-06-01T10:00:00.000000Z"),
              List.of(new HistoricalExamRecord.SubjectResult("9b000000-0000-4000-8000-000000000001", 10, 0, 20, new BigDecimal("10.00"))),
              List.of());
      baselineUsers.add(new HistoricalBaselinePage.User(SKIPPED_USER, 1L, List.of(skippedExam)));
      store.checkpoint = new Checkpoint(null, 1, 3, 1);
    } else {
      store.checkpoint = new Checkpoint(null, 1, 3, 0);
    }

    List<GradingFixtureAttempt> gradingFixtures;
    Map<String, PinnedQuestionEntry> pinned;
    try {
      Path root = W9dFixtures.repoRoot();
      gradingFixtures = GradingParitySource.parseFixtures(Files.readAllBytes(root.resolve("services/exams-api/src/__tests__/fixtures/w9-grading-fixtures.v1.json")));
      try (InputStream in = AssessmentParityReconcilerTest.class.getResourceAsStream("/w9e/pinned-baseline-questions.v1.json")) {
        if (in == null) throw new IllegalStateException("missing /w9e/pinned-baseline-questions.v1.json");
        pinned = new LinkedHashMap<>(GradingParitySource.parsePinnedFixture(in.readAllBytes()));
      }
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
    return new FakeEnv(baselineUsers, store, gradingFixtures, pinned);
  }

  private static final class FakeEnv {
    final List<HistoricalBaselinePage.User> baselineUsers;
    final FakeStore store;
    final List<GradingFixtureAttempt> gradingFixtures;
    final Map<String, PinnedQuestionEntry> pinned;

    FakeEnv(
        List<HistoricalBaselinePage.User> baselineUsers,
        FakeStore store,
        List<GradingFixtureAttempt> gradingFixtures,
        Map<String, PinnedQuestionEntry> pinned) {
      this.baselineUsers = baselineUsers;
      this.store = store;
      this.gradingFixtures = gradingFixtures;
      this.pinned = pinned;
    }

    AssessmentParityReconciler reconciler(boolean historical, boolean grading, boolean trend) {
      HistoricalBaselineSource source =
          (after, limit) -> {
            List<HistoricalBaselinePage.User> page =
                baselineUsers.stream().filter(u -> after == null || u.userId().toString().compareTo(after.toString()) > 0).limit(limit).toList();
            return new HistoricalBaselinePage(page, null);
          };
      TrendInputProjection trendProj =
          new TrendInputProjection(
              userId -> {
                List<TrendCandidate> out = new ArrayList<>();
                for (StoredBaselineResult r : store.baselineResultsOf(userId)) {
                  for (HistoricalResultRecord.SubjectLine s : r.record().subjects()) {
                    out.add(new TrendCandidate(r.record().id(), r.record().type(), r.record().date(), r.record().createdAt(), s.subjectId(), s.net()));
                  }
                }
                return out;
              });
      return new AssessmentParityReconciler(
          source,
          store,
          trendProj,
          null,
          gradingFixtures,
          id -> Optional.ofNullable(pinned.get(id)),
          new AssessmentParityReconciler.Options("w9r-test", 20, historical, grading, trend, ATTRIBUTION, ScoringRule.netWrongPenalty(4, 2)));
    }
  }

  private static final class FakeStore implements AssessmentParityStore {
    Checkpoint checkpoint;
    final Map<UUID, Long> watermarks = new LinkedHashMap<>();
    final Map<UUID, List<StoredBaselineResult>> results = new LinkedHashMap<>();

    @Override
    public Optional<Checkpoint> checkpoint(String runKey) {
      return Optional.ofNullable(checkpoint);
    }

    @Override
    public Map<UUID, Long> importedUserWatermarks() {
      return Map.copyOf(watermarks);
    }

    @Override
    public Set<UUID> baselineResultUsers() {
      Set<UUID> out = new LinkedHashSet<>();
      results.forEach((u, list) -> {
        if (!list.isEmpty()) out.add(u);
      });
      return out;
    }

    @Override
    public List<StoredBaselineResult> baselineResultsOf(UUID userId) {
      return results.getOrDefault(userId, List.of());
    }
  }
}
