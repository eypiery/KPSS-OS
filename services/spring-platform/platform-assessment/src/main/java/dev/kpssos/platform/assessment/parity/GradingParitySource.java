package dev.kpssos.platform.assessment.parity;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.application.AttemptModel.GradingKey;
import dev.kpssos.platform.assessment.application.AttemptModel.PinnedQuestion;
import dev.kpssos.platform.assessment.application.AttemptStores.GradingKeySource;
import dev.kpssos.platform.assessment.application.AttemptStores.PinnedQuestionCatalog;
import dev.kpssos.platform.assessment.domain.grading.GradableAnswer;
import dev.kpssos.platform.assessment.domain.grading.Grader;
import dev.kpssos.platform.assessment.domain.grading.GradingResult;
import dev.kpssos.platform.assessment.domain.grading.SectionTally;
import dev.kpssos.platform.assessment.domain.scoring.ScoringRule;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * W9-R grading parity helpers: parses W9-L's frozen grading fixtures ({@code w9-grading-fixtures.v1.json}) and W9-E's
 * pinned baseline fixture ({@code pinned-baseline-questions.v1.json}), optionally resolving questions &amp; keys from
 * the Assessment DB ({@link PinnedQuestionCatalog} + {@link GradingKeySource}), and runs W9-D's {@link Grader} + {@link
 * ScoringRule} to check {@code grading = fixtures}.
 */
public final class GradingParitySource {

  private static final ObjectMapper JSON = new ObjectMapper();

  private GradingParitySource() {}

  /** One item in a W9-L grading fixture attempt. */
  public record GradingItem(String legacyItemId, Integer selectedPosition) {
    public GradingItem {
      Objects.requireNonNull(legacyItemId, "legacyItemId");
      if (selectedPosition != null && selectedPosition < 0) {
        throw new IllegalArgumentException("selectedPosition must not be negative");
      }
    }
  }

  /** One grading attempt from {@code w9-grading-fixtures.v1.json}. */
  public record GradingFixtureAttempt(String key, List<GradingItem> items, List<SectionTally> expectedSections) {
    public GradingFixtureAttempt {
      Objects.requireNonNull(key, "key");
      items = List.copyOf(Objects.requireNonNull(items, "items"));
      expectedSections = List.copyOf(Objects.requireNonNull(expectedSections, "expectedSections"));
      if (items.isEmpty()) {
        throw new IllegalArgumentException("grading fixture attempt must have at least one item");
      }
    }
  }

  /** One pinned question + key as grading parity needs it. */
  public record PinnedQuestionEntry(
      String legacyItemId,
      UUID questionVersionId,
      String contentHash,
      String subject,
      List<UUID> optionIds,
      UUID correctOptionId) {

    public PinnedQuestionEntry {
      Objects.requireNonNull(legacyItemId, "legacyItemId");
      Objects.requireNonNull(questionVersionId, "questionVersionId");
      Objects.requireNonNull(contentHash, "contentHash");
      Objects.requireNonNull(subject, "subject");
      optionIds = List.copyOf(Objects.requireNonNull(optionIds, "optionIds"));
      Objects.requireNonNull(correctOptionId, "correctOptionId");
    }
  }

  /** Lookup of pinned questions + keys by {@code legacyItemId}. */
  @FunctionalInterface
  public interface PinnedLookup {
    Optional<PinnedQuestionEntry> find(String legacyItemId);
  }

  /** Outcome of checking all grading fixtures. */
  public record GradingOutcome(int checked, int passed, int mismatches, List<AssessmentParityReport.Finding> findings) {
    public GradingOutcome {
      findings = List.copyOf(findings);
    }
  }

  /** Parses {@code w9-grading-fixtures.v1.json} bytes. */
  public static List<GradingFixtureAttempt> parseFixtures(byte[] bytes) {
    JsonNode root;
    try {
      root = JSON.readTree(new String(Objects.requireNonNull(bytes, "bytes"), StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new IllegalArgumentException("grading fixtures are not valid JSON", e);
    }
    if (!"kpss-w9-grading-fixtures/v1".equals(root.path("format").asText())) {
      throw new IllegalArgumentException("unexpected grading fixtures format");
    }
    List<GradingFixtureAttempt> out = new ArrayList<>();
    for (JsonNode a : root.path("attempts")) {
      List<GradingItem> items = new ArrayList<>();
      for (JsonNode i : a.path("items")) {
        JsonNode p = i.get("selectedPosition");
        items.add(new GradingItem(i.path("legacyItemId").asText(), p == null || p.isNull() ? null : p.asInt()));
      }
      List<SectionTally> expected = new ArrayList<>();
      for (JsonNode s : a.path("expected").path("sections")) {
        expected.add(
            new SectionTally(
                s.path("subject").asText(),
                s.path("correct").asInt(),
                s.path("wrong").asInt(),
                s.path("blank").asInt(),
                new BigDecimal(s.path("net").asText())));
      }
      out.add(new GradingFixtureAttempt(a.path("key").asText(), items, expected));
    }
    if (out.isEmpty()) {
      throw new IllegalArgumentException("grading fixtures contain no attempt");
    }
    return out;
  }

  /** Parses {@code pinned-baseline-questions.v1.json} bytes into a {@code legacyItemId -> entry} map. */
  public static Map<String, PinnedQuestionEntry> parsePinnedFixture(byte[] bytes) {
    JsonNode root;
    try {
      root = JSON.readTree(new String(Objects.requireNonNull(bytes, "bytes"), StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new IllegalArgumentException("pinned fixture is not valid JSON", e);
    }
    if (!"kpss-w9e-pinned-baseline-questions/v1".equals(root.path("format").asText())) {
      throw new IllegalArgumentException("unexpected pinned fixture format");
    }
    Map<String, PinnedQuestionEntry> out = new LinkedHashMap<>();
    for (JsonNode q : root.path("questions")) {
      JsonNode s = q.path("snapshot");
      List<UUID> options = new ArrayList<>();
      for (JsonNode o : s.path("options")) {
        options.add(UUID.fromString(o.path("id").asText()));
      }
      String legacyId = q.path("legacyItemId").asText();
      out.put(
          legacyId,
          new PinnedQuestionEntry(
              legacyId,
              UUID.fromString(q.path("questionVersionId").asText()),
              q.path("contentHash").asText(),
              s.path("subject").asText(),
              options,
              UUID.fromString(q.path("correctOptionId").asText())));
    }
    if (out.isEmpty()) {
      throw new IllegalArgumentException("pinned fixture contains no questions");
    }
    return out;
  }

  /**
   * DB-backed lookup: uses {@code idIndex} only to map {@code legacyItemId -> questionVersionId}, and reads the actual
   * snapshot and grading key from Assessment's runtime and grader pools.
   */
  public static PinnedLookup fromDatabase(
      Map<String, PinnedQuestionEntry> idIndex, PinnedQuestionCatalog catalog, GradingKeySource keySource) {
    Objects.requireNonNull(idIndex, "idIndex");
    Objects.requireNonNull(catalog, "catalog");
    Objects.requireNonNull(keySource, "keySource");
    List<UUID> allIds = idIndex.values().stream().map(PinnedQuestionEntry::questionVersionId).distinct().toList();
    Map<UUID, PinnedQuestion> pinned = catalog.find(allIds);
    Map<UUID, GradingKey> keys = keySource.keys(allIds);
    return legacyItemId -> {
      PinnedQuestionEntry ref = idIndex.get(legacyItemId);
      if (ref == null) return Optional.empty();
      PinnedQuestion pq = pinned.get(ref.questionVersionId());
      GradingKey gk = keys.get(ref.questionVersionId());
      if (pq == null || gk == null) return Optional.empty();
      if (!pq.contentHash().equals(gk.contentHash()) || !pq.contentHash().equals(ref.contentHash())) {
        return Optional.empty();
      }
      return Optional.of(
          new PinnedQuestionEntry(
              legacyItemId, pq.questionVersionId(), pq.contentHash(), pq.subject(), pq.optionIds(), gk.correctOptionId()));
    };
  }

  /** Grades every fixture attempt with {@link Grader#grade} under {@code rule} and collects any mismatch findings. */
  public static GradingOutcome evaluate(
      List<GradingFixtureAttempt> fixtures, PinnedLookup pinnedLookup, ScoringRule rule) {
    Objects.requireNonNull(fixtures, "fixtures");
    Objects.requireNonNull(pinnedLookup, "pinnedLookup");
    Objects.requireNonNull(rule, "rule");
    List<AssessmentParityReport.Finding> findings = new ArrayList<>();
    int passed = 0;
    int mismatches = 0;
    for (GradingFixtureAttempt attempt : fixtures) {
      List<GradableAnswer> answers = new ArrayList<>(attempt.items().size());
      boolean missingQuestion = false;
      for (GradingItem item : attempt.items()) {
        Optional<PinnedQuestionEntry> entry = pinnedLookup.find(item.legacyItemId());
        if (entry.isEmpty()) {
          findings.add(
              new AssessmentParityReport.Finding(
                  AssessmentParityReport.Check.GRADING,
                  "GRADING_QUESTION_OR_KEY_MISSING",
                  "attempt:" + attempt.key() + ":" + item.legacyItemId()));
          missingQuestion = true;
          break;
        }
        PinnedQuestionEntry q = entry.get();
        UUID selectedOptionId = null;
        if (item.selectedPosition() != null) {
          if (item.selectedPosition() >= q.optionIds().size()) {
            findings.add(
                new AssessmentParityReport.Finding(
                    AssessmentParityReport.Check.GRADING,
                    "GRADING_POSITION_OUT_OF_RANGE",
                    "attempt:" + attempt.key() + ":" + item.legacyItemId()));
            missingQuestion = true;
            break;
          }
          selectedOptionId = q.optionIds().get(item.selectedPosition());
        }
        answers.add(new GradableAnswer(q.questionVersionId(), q.subject(), selectedOptionId, q.correctOptionId()));
      }
      if (missingQuestion) {
        mismatches++;
        continue;
      }
      GradingResult graded = Grader.grade(answers, rule);
      if (!sectionsEqual(attempt.expectedSections(), graded.sections())) {
        findings.add(
            new AssessmentParityReport.Finding(
                AssessmentParityReport.Check.GRADING, "GRADING_FIXTURE_MISMATCH", "attempt:" + attempt.key()));
        mismatches++;
      } else {
        passed++;
      }
    }
    return new GradingOutcome(fixtures.size(), passed, mismatches, findings);
  }

  private static boolean sectionsEqual(List<SectionTally> expected, List<SectionTally> actual) {
    if (expected.size() != actual.size()) return false;
    for (int i = 0; i < expected.size(); i++) {
      SectionTally e = expected.get(i);
      SectionTally a = actual.get(i);
      if (!e.section().equals(a.section())
          || e.correct() != a.correct()
          || e.wrong() != a.wrong()
          || e.blank() != a.blank()
          || e.net().compareTo(a.net()) != 0) {
        return false;
      }
    }
    return true;
  }
}
