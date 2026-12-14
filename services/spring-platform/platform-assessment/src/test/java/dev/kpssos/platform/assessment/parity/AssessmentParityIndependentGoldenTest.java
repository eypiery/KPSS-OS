package dev.kpssos.platform.assessment.parity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.backfill.BaselineAttribution;
import dev.kpssos.platform.assessment.backfill.HistoricalBackfillStore.Checkpoint;
import dev.kpssos.platform.assessment.backfill.HistoricalBaselinePage;
import dev.kpssos.platform.assessment.backfill.HistoricalExamRecord;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord;
import dev.kpssos.platform.assessment.domain.trend.TrendCandidate;
import dev.kpssos.platform.assessment.parity.AssessmentParityStore.StoredBaselineResult;
import dev.kpssos.platform.assessment.trend.TrendInputProjection;
import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * W9-R — Java half of the independent recomputation check: runs {@link AssessmentParityReconciler} over each shared
 * {@code /w9r/reconciliation-<name>.json} fixture and holds {@link AssessmentParityReport#independentProjection()} to
 * {@code /w9r/reconciliation-<name>.golden.json}, the exact golden {@code expected-assessment-state.ts} must match.
 */
class AssessmentParityIndependentGoldenTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  @ParameterizedTest
  @ValueSource(strings = {"clean", "drift", "ambiguous", "no-comparable"})
  void reconcilerIndependentProjectionMatchesGolden(String name) throws Exception {
    JsonNode fixture = readResource("/w9r/reconciliation-" + name + ".json");
    JsonNode expectedGolden = readResource("/w9r/reconciliation-" + name + ".golden.json");

    boolean historical = fixture.get("historical").asBoolean();
    boolean trend = fixture.get("trend").asBoolean();
    JsonNode cpNode = fixture.get("checkpoint");
    Checkpoint checkpoint =
        (cpNode == null || cpNode.isNull()) ? null : new Checkpoint(null, 1, 0, cpNode.get("skippedIneligible").asLong());

    BaselineAttribution attribution = null;
    if (fixture.hasNonNull("attribution")) {
      JsonNode attr = fixture.get("attribution");
      UUID examVersionId = UUID.fromString(attr.get("examVersionId").asText());
      Map<UUID, UUID> prepMap = new LinkedHashMap<>();
      attr.get("preparationIdsByUser").fields().forEachRemaining(e -> prepMap.put(UUID.fromString(e.getKey()), UUID.fromString(e.getValue().asText())));
      attribution = new BaselineAttribution(examVersionId, prepMap::get);
    }

    List<HistoricalBaselinePage.User> baselineUsers = new ArrayList<>();
    for (JsonNode u : fixture.get("baselineUsers")) {
      UUID userId = UUID.fromString(u.get("userId").asText());
      long wm = u.get("watermark").asLong();
      List<HistoricalExamRecord> exams = new ArrayList<>();
      for (JsonNode e : u.get("exams")) exams.add(parseExam(e));
      baselineUsers.add(new HistoricalBaselinePage.User(userId, wm, exams));
    }

    Map<UUID, Long> watermarks = new LinkedHashMap<>();
    Map<UUID, List<StoredBaselineResult>> results = new LinkedHashMap<>();
    for (JsonNode su : fixture.get("springUsers")) {
      UUID userId = UUID.fromString(su.get("userId").asText());
      if (!su.get("watermark").isNull()) watermarks.put(userId, su.get("watermark").asLong());
      List<StoredBaselineResult> list = new ArrayList<>();
      for (JsonNode sr : su.get("results")) {
        HistoricalExamRecord exam = parseExam(sr.get("exam"));
        list.add(
            new StoredBaselineResult(
                AssessmentParityReconciler.toCanonicalRecord(exam),
                UUID.fromString(sr.get("preparationId").asText()),
                UUID.fromString(sr.get("examVersionId").asText()),
                sr.get("attemptId").isNull() ? null : UUID.fromString(sr.get("attemptId").asText()),
                sr.get("sourceWatermark").asLong(),
                sr.get("migratedAt").isNull() ? null : Instant.parse(sr.get("migratedAt").asText())));
      }
      results.put(userId, list);
    }

    AssessmentParityStore store =
        new AssessmentParityStore() {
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
            results.forEach((u, l) -> {
              if (!l.isEmpty()) out.add(u);
            });
            return out;
          }

          @Override
          public List<StoredBaselineResult> baselineResultsOf(UUID userId) {
            return results.getOrDefault(userId, List.of());
          }
        };

    TrendInputProjection trendProjection =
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

    AssessmentParityReconciler reconciler =
        new AssessmentParityReconciler(
            (after, limit) -> {
              List<HistoricalBaselinePage.User> page =
                  baselineUsers.stream().filter(u -> after == null || u.userId().toString().compareTo(after.toString()) > 0).limit(limit).toList();
              return new HistoricalBaselinePage(page, null);
            },
            store,
            trendProjection,
            null,
            List.of(),
            null,
            new AssessmentParityReconciler.Options("w9r-golden", 20, historical, false, trend, attribution, null));

    AssessmentParityReport report = reconciler.run();
    JsonNode actualProjection = JSON.readTree(report.independentProjection());
    assertThat(actualProjection).isEqualTo(expectedGolden);
  }

  private static HistoricalExamRecord parseExam(JsonNode e) {
    List<HistoricalExamRecord.SubjectResult> subjects = new ArrayList<>();
    for (JsonNode s : e.get("subjects")) {
      BigDecimal net = s.get("net").decimalValue().setScale(2);
      subjects.add(
          new HistoricalExamRecord.SubjectResult(
              s.get("subjectId").asText(), s.get("correct").asInt(), s.get("wrong").asInt(), s.get("blank").asInt(), net));
    }
    List<HistoricalExamRecord.TopicResult> topics = new ArrayList<>();
    for (JsonNode t : e.get("topics")) {
      topics.add(
          new HistoricalExamRecord.TopicResult(
              t.get("topicId").asText(), t.get("correctCount").asInt(), t.get("wrongCount").asInt(), t.get("blankCount").asInt()));
    }
    return new HistoricalExamRecord(
        UUID.fromString(e.get("id").asText()),
        UUID.fromString(e.get("userId").asText()),
        LocalDate.parse(e.get("date").asText()),
        e.get("name").asText(),
        e.get("publisher").isNull() ? null : e.get("publisher").asText(),
        e.get("type").asText(),
        e.get("durationMin").isNull() ? null : e.get("durationMin").asInt(),
        e.get("totalQuestions").asInt(),
        e.get("note").isNull() ? null : e.get("note").asText(),
        Instant.parse(e.get("createdAt").asText()),
        Instant.parse(e.get("updatedAt").asText()),
        subjects,
        topics);
  }

  private static JsonNode readResource(String path) throws Exception {
    try (InputStream in = AssessmentParityIndependentGoldenTest.class.getResourceAsStream(path)) {
      if (in == null) throw new IllegalStateException("missing test resource " + path);
      return JSON.readTree(new String(in.readAllBytes(), StandardCharsets.UTF_8));
    }
  }
}
