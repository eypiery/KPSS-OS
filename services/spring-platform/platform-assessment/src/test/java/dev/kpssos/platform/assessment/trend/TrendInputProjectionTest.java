package dev.kpssos.platform.assessment.trend;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.assessment.AssessmentProvisioning;
import dev.kpssos.platform.assessment.backfill.BaselineAttribution;
import dev.kpssos.platform.assessment.backfill.HistoricalBackfillService;
import dev.kpssos.platform.assessment.backfill.HistoricalBaselinePage;
import dev.kpssos.platform.assessment.backfill.HistoricalExamRecord;
import dev.kpssos.platform.assessment.backfill.JdbcHistoricalBackfillStore;
import dev.kpssos.platform.assessment.backfill.LegacyCurriculumMapping;
import dev.kpssos.platform.assessment.domain.W9dFixtures;
import dev.kpssos.platform.assessment.domain.W9dFixtures.SeedExam;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord;
import dev.kpssos.platform.assessment.domain.trend.SubjectTrend;
import dev.kpssos.platform.assessment.domain.trend.TrendCandidate;
import dev.kpssos.platform.assessment.domain.trend.TrendEvaluation;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W9-R {@code TrendInputProjectionTest} (WAVE9_EXECUTION_BRIEF §4 W9-R, §5 item 9): {@link TrendInputProjection} over
 * stored {@code MIGRATION_BASELINE} results on PostgreSQL 17 reproduces W9-L's {@code /trend-inputs} golden for every
 * seed user and classifies U1's {@code (date, createdAt)} tie as {@code AMBIGUOUS}.
 */
class TrendInputProjectionTest {

  private static final UUID U1 = UUID.fromString("9a000000-0000-4000-8000-000000000001");
  private static final UUID U2 = UUID.fromString("9a000000-0000-4000-8000-000000000002");
  private static final UUID U3 = UUID.fromString("9a000000-0000-4000-8000-000000000003");
  private static final UUID U4 = UUID.fromString("9a000000-0000-4000-8000-000000000004");
  private static final UUID TIE_EXAM = UUID.fromString("9e000000-0001-4000-8000-000000000003");
  private static final UUID EXAM_VERSION = UUID.fromString("c82f749e-1497-3b9b-b450-a541160f4f3f");
  private static final Instant MIGRATED_AT = Instant.parse("2026-11-20T00:00:00.000000Z");

  @Test
  void pureProjectionWithInMemorySourceMatchesLegacyGolden() {
    List<SeedExam> seed = W9dFixtures.liveSeedExams();
    TrendInputProjection projection =
        new TrendInputProjection(
            userId -> {
              List<TrendCandidate> out = new ArrayList<>();
              for (SeedExam s : seed) {
                if (!s.userId().equals(userId)) continue;
                HistoricalResultRecord r = s.record();
                Instant createdAt = r.id().equals(TIE_EXAM) ? r.createdAt().minus(1, ChronoUnit.MICROS) : r.createdAt();
                for (HistoricalResultRecord.SubjectLine line : r.subjects()) {
                  out.add(new TrendCandidate(r.id(), r.type(), r.date(), createdAt, line.subjectId(), line.net()));
                }
              }
              return out;
            });

    assertMatchesGoldenForAllSeedUsers(projection, false);
  }

  @Test
  void storedResultsOnPostgres17ProjectToLegacyGoldenAndDetectTies() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated();
        ContextBoundDataSource backfillDs = p.newBackfillDataSource();
        ContextBoundDataSource runtimeDs = p.newRuntimeDataSource()) {

      backfillSeed(backfillDs, false, "w9r-trend-raw");
      // As-is L seed: U1 tie is AMBIGUOUS across all 5 subjects; U2/U3/U4 are empty
      TrendInputProjection runtimeProjection = new TrendInputProjection(new JdbcTrendCandidateSource(runtimeDs.dataSource()));
      TrendEvaluation u1Raw = runtimeProjection.project(U1);
      assertThat(u1Raw.ambiguous()).isTrue();
      assertThat(u1Raw.subjects()).isEmpty();
      assertThat(u1Raw.ambiguousSubjectIds()).containsExactlyElementsOf(goldenSubjectIds(U1));
      assertEmptyTrend(runtimeProjection, List.of(U2, U3, U4));

      // With tie resolved by 1 microsecond, stored results match L's /trend-inputs golden via both runtime & backfill pools
      backfillSeed(backfillDs, true, "w9r-trend-resolved");
      assertMatchesGoldenForAllSeedUsers(runtimeProjection, true);
      TrendInputProjection backfillProjection = new TrendInputProjection(new JdbcTrendCandidateSource(backfillDs.dataSource()));
      assertMatchesGoldenForAllSeedUsers(backfillProjection, true);
    }
  }

  private static void assertMatchesGoldenForAllSeedUsers(TrendInputProjection projection, boolean checkAllViaProjectAll) {
    Map<UUID, TrendEvaluation> evaluations =
        checkAllViaProjectAll
            ? projection.projectAll(List.of(U1, U2, U3, U4))
            : Map.of(U1, projection.project(U1), U2, projection.project(U2), U3, projection.project(U3), U4, projection.project(U4));

    TrendEvaluation u1 = evaluations.get(U1);
    assertThat(u1.ambiguous()).isFalse();
    JsonNode legacyU1 = legacyTrendBody(U1).path("subjects");
    assertThat(u1.subjects()).hasSize(legacyU1.size());
    for (int i = 0; i < legacyU1.size(); i++) {
      JsonNode l = legacyU1.get(i);
      SubjectTrend t = u1.subjects().get(i);
      assertThat(t.subjectId()).isEqualTo(l.path("subjectId").asText());
      assertThat(t.latestExamId().toString()).isEqualTo(l.path("latestExamId").asText());
      List<BigDecimal> nets = new ArrayList<>();
      for (JsonNode n : l.path("lastThreeNetsChronological")) nets.add(n.decimalValue());
      assertThat(t.lastThreeNetsChronological()).usingElementComparator(BigDecimal::compareTo).containsExactlyElementsOf(nets);
    }
    for (UUID emptyUser : List.of(U2, U3, U4)) {
      assertThat(legacyTrendBody(emptyUser).path("subjects").size()).isZero();
      assertThat(evaluations.get(emptyUser).subjects()).isEmpty();
      assertThat(evaluations.get(emptyUser).ambiguous()).isFalse();
    }
  }

  private static void assertEmptyTrend(TrendInputProjection projection, List<UUID> users) {
    for (UUID u : users) {
      TrendEvaluation e = projection.project(u);
      assertThat(e.subjects()).isEmpty();
      assertThat(e.ambiguous()).isFalse();
    }
  }

  private static void backfillSeed(ContextBoundDataSource backfillDs, boolean resolveTie, String runKey) {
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
    long watermarkBase = resolveTie ? 20L : 10L;
    List<HistoricalBaselinePage.User> users = List.of(
        new HistoricalBaselinePage.User(U1, watermarkBase + 1, byUser.get(U1)),
        new HistoricalBaselinePage.User(U2, watermarkBase + 2, byUser.get(U2)),
        new HistoricalBaselinePage.User(U3, watermarkBase + 3, byUser.get(U3)));
    HistoricalBackfillService backfill =
        new HistoricalBackfillService(
            (after, limit) -> {
              List<HistoricalBaselinePage.User> page =
                  users.stream().filter(u -> after == null || u.userId().toString().compareTo(after.toString()) > 0).limit(limit).toList();
              return new HistoricalBaselinePage(page, null);
            },
            u -> dev.kpssos.platform.assessment.backfill.BackfillEligibility.Answer.ELIGIBLE,
            new LegacyCurriculumMapping() {
              @Override
              public Optional<UUID> curriculumSubjectId(String legacySubjectId) {
                return Optional.empty();
              }

              @Override
              public Optional<UUID> curriculumTopicId(String legacyTopicId) {
                return Optional.empty();
              }
            },
            new BaselineAttribution(EXAM_VERSION, u -> new UUID(0x9900000000004000L, u.getLeastSignificantBits())),
            new JdbcHistoricalBackfillStore(backfillDs.dataSource()),
            Clock.fixed(MIGRATED_AT, ZoneOffset.UTC),
            20);
    backfill.run(runKey);
  }

  private static JsonNode legacyTrendBody(UUID userId) {
    for (JsonNode c : W9dFixtures.read(W9dFixtures.LEGACY_GOLDEN).path("captures")) {
      if (c.path("path").asText().equals("/v1/internal/exams/trend-inputs?userId=" + userId)) {
        return c.path("body");
      }
    }
    throw new AssertionError("no trend-inputs capture for " + userId);
  }

  private static List<String> goldenSubjectIds(UUID userId) {
    List<String> ids = new ArrayList<>();
    for (JsonNode s : legacyTrendBody(userId).path("subjects")) ids.add(s.path("subjectId").asText());
    return ids;
  }
}
