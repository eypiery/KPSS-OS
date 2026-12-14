package dev.kpssos.platform.assessment.domain;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord.SubjectLine;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord.TopicLine;
import dev.kpssos.platform.assessment.domain.scoring.ScoringRule;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Repo-relative readers of W9-L's committed, frozen fixtures (WAVE9 §4 W9-L; never regenerated here). W9-D reads them
 * read-only from {@code services/exams-api/src/__tests__/fixtures/}.
 */
public final class W9dFixtures {

  public static final String FIXTURES = "services/exams-api/src/__tests__/fixtures/";
  public static final String NET_FIXTURES = FIXTURES + "w9-net-fixtures.v1.json";
  public static final String SEED = FIXTURES + "w9-legacy-seed.v1.json";
  public static final String RECORD_HASHES = FIXTURES + "w9-historical-record-hashes.v1.json";
  public static final String LEGACY_GOLDEN = FIXTURES + "w9-legacy-output-golden.json";

  /** The KPSS v1 policy values ({@code exam-scoring-policy.v1}, D-W9-1): the import recomputes the legacy net with them. */
  public static final ScoringRule KPSS_V1_RULE = ScoringRule.netWrongPenalty(4, 2);

  private static final ObjectMapper JSON = new ObjectMapper();

  private W9dFixtures() {}

  public static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isDirectory(dir.resolve(FIXTURES)) && Files.isDirectory(dir.resolve("services/spring-platform"))) {
        return dir;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("repository root not found from " + Path.of("").toAbsolutePath());
  }

  public static JsonNode read(String repoRelative) {
    try {
      return JSON.readTree(repoRoot().resolve(repoRelative).toFile());
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** One live seed exam (deleted exams excluded) with its owner, as the T7 record the import stores. */
  public record SeedExam(UUID userId, JsonNode exam, HistoricalResultRecord record) {}

  /**
   * Every LIVE seed record (the deletion script applied), in the T7 shape. {@code net} is what the legacy import stores:
   * the server-side recomputation {@code correct - wrong / 4} at scale 2 (the seed carries counts only).
   */
  public static List<SeedExam> liveSeedExams() {
    JsonNode seed = read(SEED);
    Set<String> deleted = new HashSet<>();
    for (JsonNode d : seed.path("deletions")) deleted.add(d.path("examId").asText());
    List<SeedExam> out = new ArrayList<>();
    for (JsonNode user : seed.path("users")) {
      JsonNode imp = user.get("import");
      if (imp == null || imp.isNull()) continue;
      UUID userId = UUID.fromString(user.path("userId").asText());
      for (JsonNode exam : imp.path("exams")) {
        String examId = exam.path("id").asText();
        if (deleted.contains(examId)) continue;
        List<SubjectLine> subjects = new ArrayList<>();
        for (JsonNode s : imp.path("examSubjectResults")) {
          if (!examId.equals(s.path("examId").asText())) continue;
          int correct = s.path("correct").intValue();
          int wrong = s.path("wrong").intValue();
          int blank = s.path("blank").intValue();
          subjects.add(new SubjectLine(s.path("subjectId").asText(), correct, wrong, blank, KPSS_V1_RULE.net(correct, wrong, blank)));
        }
        List<TopicLine> topics = new ArrayList<>();
        for (JsonNode t : imp.path("examTopicResults")) {
          if (!examId.equals(t.path("examId").asText())) continue;
          topics.add(new TopicLine(t.path("topicId").asText(), t.path("correctCount").intValue(), t.path("wrongCount").intValue(), t.path("blankCount").intValue()));
        }
        HistoricalResultRecord record =
            new HistoricalResultRecord(
                UUID.fromString(examId),
                userId,
                LocalDate.parse(exam.path("date").asText()),
                exam.path("name").textValue(),
                exam.path("publisher").isNull() ? null : exam.path("publisher").textValue(),
                exam.path("note").isNull() ? null : exam.path("note").textValue(),
                exam.path("type").textValue(),
                exam.path("durationMin").isNull() ? null : exam.path("durationMin").intValue(),
                exam.path("totalQuestions").intValue(),
                Instant.parse(exam.path("createdAt").asText()),
                Instant.parse(exam.path("updatedAt").asText()),
                subjects,
                topics);
        out.add(new SeedExam(userId, exam, record));
      }
    }
    return out;
  }
}
