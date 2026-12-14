package dev.kpssos.platform.assessment.domain.trend;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.assessment.domain.W9dFixtures;
import dev.kpssos.platform.assessment.domain.W9dFixtures.SeedExam;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord.SubjectLine;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W9-D {@code TrendRuleV1Test} (WAVE9 §4 W9-D, C9, DEV_READY(9) item 9): the pure v1 rule reproduces the legacy
 * {@code getCronTrendInputs} on W9-L's seed, and the seed's same-{@code (date, createdAt)} pair is {@code AMBIGUOUS}.
 */
class TrendRuleV1Test {

  private static final String U1 = "9a000000-0000-4000-8000-000000000001";
  private static final UUID TIE_A = UUID.fromString("9e000000-0001-4000-8000-000000000003");
  private static final UUID TIE_B = UUID.fromString("9e000000-0001-4000-8000-000000000004");

  private static List<TrendCandidate> candidates(String userId, UUID shiftedExam) {
    List<TrendCandidate> out = new ArrayList<>();
    for (SeedExam s : W9dFixtures.liveSeedExams()) {
      if (!s.userId().toString().equals(userId)) continue;
      HistoricalResultRecord r = s.record();
      Instant createdAt = r.id().equals(shiftedExam) ? r.createdAt().minus(1, ChronoUnit.MICROS) : r.createdAt();
      for (SubjectLine line : r.subjects()) out.add(new TrendCandidate(r.id(), r.type(), r.date(), createdAt, line.subjectId(), line.net()));
    }
    return out;
  }

  private static JsonNode legacyTrendBody(String userId) {
    for (JsonNode c : W9dFixtures.read(W9dFixtures.LEGACY_GOLDEN).path("captures")) {
      if (c.path("path").asText().equals("/v1/internal/exams/trend-inputs?userId=" + userId)) return c.path("body");
    }
    throw new AssertionError("no trend-inputs capture for " + userId);
  }

  @Test
  void theSeedTieIsAmbiguousForEverySubjectItTouches() {
    TrendEvaluation evaluation = TrendRuleV1.standard().evaluate(candidates(U1, null));

    assertThat(evaluation.ambiguous()).isTrue();
    assertThat(evaluation.subjects()).isEmpty();
    List<String> legacySubjects = new ArrayList<>();
    for (JsonNode s : legacyTrendBody(U1).path("subjects")) legacySubjects.add(s.path("subjectId").asText());
    assertThat(evaluation.ambiguousSubjectIds()).containsExactlyElementsOf(legacySubjects);
  }

  @Test
  void withTheTieResolvedEitherWayTheRuleEqualsTheLegacyGolden() {
    JsonNode legacy = legacyTrendBody(U1).path("subjects");
    for (UUID shifted : new UUID[] {TIE_A, TIE_B}) {
      TrendEvaluation evaluation = TrendRuleV1.standard().evaluate(candidates(U1, shifted));
      assertThat(evaluation.ambiguous()).isFalse();
      assertThat(evaluation.subjects()).hasSize(legacy.size());
      for (int i = 0; i < legacy.size(); i++) {
        JsonNode l = legacy.get(i);
        SubjectTrend t = evaluation.subjects().get(i);
        assertThat(t.subjectId()).isEqualTo(l.path("subjectId").asText());
        assertThat(t.latestExamId().toString()).isEqualTo(l.path("latestExamId").asText());
        List<BigDecimal> legacyNets = new ArrayList<>();
        for (JsonNode n : l.path("lastThreeNetsChronological")) legacyNets.add(n.decimalValue());
        assertThat(t.lastThreeNetsChronological()).usingElementComparator(BigDecimal::compareTo).containsExactlyElementsOf(legacyNets);
      }
    }
  }

  @Test
  void theOtherSeedUsersMatchTheLegacyEmptyAnswer() {
    for (String user : new String[] {"9a000000-0000-4000-8000-000000000002", "9a000000-0000-4000-8000-000000000003", "9a000000-0000-4000-8000-000000000004"}) {
      TrendEvaluation evaluation = TrendRuleV1.standard().evaluate(candidates(user, null));
      assertThat(legacyTrendBody(user).path("subjects").size()).isZero();
      assertThat(evaluation.subjects()).isEmpty();
      assertThat(evaluation.ambiguous()).isFalse();
    }
  }

  @Test
  void onlyGenelDenemeCountsNewestThreeChronologicalAndInputOrderIsIrrelevant() {
    Instant t = Instant.parse("2026-01-01T00:00:00Z");
    List<TrendCandidate> rows = new ArrayList<>();
    rows.add(cand(1, "genel_deneme", "2026-01-01", t, "s", "1.00"));
    rows.add(cand(2, "genel_deneme", "2026-01-02", t, "s", "2.00"));
    rows.add(cand(3, "genel_deneme", "2026-01-02", t.plusSeconds(1), "s", "3.00")); // same date, later createdAt = newer
    rows.add(cand(4, "genel_deneme", "2026-01-03", t, "s", "4.00"));
    rows.add(cand(5, "gy_brans", "2026-02-01", t, "s", "99.00")); // newer, but not genel_deneme
    rows.add(cand(6, "genel_deneme", "2026-01-05", t, "short", "5.00"));
    rows.add(cand(7, "genel_deneme", "2026-01-06", t, "short", "6.00")); // only two rows -> nothing

    TrendEvaluation reference = TrendRuleV1.standard().evaluate(rows);
    assertThat(reference.ambiguous()).isFalse();
    assertThat(reference.subjects()).hasSize(1);
    SubjectTrend s = reference.subjects().get(0);
    assertThat(s.subjectId()).isEqualTo("s");
    assertThat(s.latestExamId()).isEqualTo(id(4));
    assertThat(s.lastThreeNetsChronological()).containsExactly(new BigDecimal("2.00"), new BigDecimal("3.00"), new BigDecimal("4.00"));

    Collections.reverse(rows);
    assertThat(TrendRuleV1.standard().evaluate(rows)).isEqualTo(reference);
  }

  @Test
  void aTieDecidingRankThreeIsAmbiguousButATieBeyondTheWindowIsNot() {
    Instant t = Instant.parse("2026-01-01T00:00:00Z");
    List<TrendCandidate> edge =
        List.of(
            cand(1, "genel_deneme", "2026-01-04", t, "s", "1.00"),
            cand(2, "genel_deneme", "2026-01-03", t, "s", "2.00"),
            cand(3, "genel_deneme", "2026-01-02", t, "s", "3.00"),
            cand(4, "genel_deneme", "2026-01-02", t, "s", "4.00")); // ranks 3 and 4 tie
    assertThat(TrendRuleV1.standard().evaluate(edge).ambiguousSubjectIds()).containsExactly("s");

    List<TrendCandidate> beyond =
        List.of(
            cand(1, "genel_deneme", "2026-01-05", t, "s", "1.00"),
            cand(2, "genel_deneme", "2026-01-04", t, "s", "2.00"),
            cand(3, "genel_deneme", "2026-01-03", t, "s", "3.00"),
            cand(4, "genel_deneme", "2026-01-02", t, "s", "4.00"),
            cand(5, "genel_deneme", "2026-01-02", t, "s", "5.00")); // ranks 4 and 5 tie: irrelevant
    TrendEvaluation e = TrendRuleV1.standard().evaluate(beyond);
    assertThat(e.ambiguous()).isFalse();
    assertThat(e.subjects().get(0).latestExamId()).isEqualTo(id(1));

    List<TrendCandidate> tooFew =
        List.of(cand(1, "genel_deneme", "2026-01-02", t, "s", "1.00"), cand(2, "genel_deneme", "2026-01-02", t, "s", "2.00"));
    TrendEvaluation few = TrendRuleV1.standard().evaluate(tooFew);
    assertThat(few.subjects()).isEmpty();
    assertThat(few.ambiguous()).as("below three rows the legacy output is empty whatever the order").isFalse();
  }

  @Test
  void aRepeatedExamSubjectPairIsRefused() {
    Instant t = Instant.parse("2026-01-01T00:00:00Z");
    TrendCandidate c = cand(1, "genel_deneme", "2026-01-01", t, "s", "1.00");
    assertThatThrownBy(() -> TrendRuleV1.standard().evaluate(List.of(c, c))).isInstanceOf(IllegalArgumentException.class);
  }

  private static UUID id(int n) {
    return new UUID(0x7e0d000000004000L, 0x8000000000000000L | n);
  }

  private static TrendCandidate cand(int exam, String type, String date, Instant createdAt, String subject, String net) {
    return new TrendCandidate(id(exam), type, LocalDate.parse(date), createdAt, subject, new BigDecimal(net));
  }
}
