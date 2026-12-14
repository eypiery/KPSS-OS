package dev.kpssos.platform.assessment.application;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.application.ScoringPolicyPort.ScoringPolicyPin;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W9-E test data: the frozen pinned fixture ({@code /w9e/pinned-baseline-questions.v1.json}, generated and drift-checked
 * by {@code PinnedBaselineFixtureTest} in platform-app) and W9-L's committed grading fixtures (read repo-relative,
 * never copied). A missing file FAILS, never skips.
 *
 * <p>The scoring policy is FAKED until the R2 gate (WAVE9 §3.3 seam: "E fakes K's query"): the KPSS v1 rule values of
 * D-W9-1 ({@code NET_WRONG_PENALTY}, 4, scale 2) with the KPSS v1 total of 120 questions, under a synthetic id and hash.
 * The real W9-K policy is bound in platform-app ({@code AssessmentCompositionConfiguration}).
 */
public final class W9eFixtures {

  public static final String PINNED_RESOURCE = "/w9e/pinned-baseline-questions.v1.json";
  public static final String GRADING_FIXTURES = "services/exams-api/src/__tests__/fixtures/w9-grading-fixtures.v1.json";

  /** Synthetic stand-in of W9-K's KPSS v1 policy (id and hash synthetic; the rule values are D-W9-1's). */
  public static final ScoringPolicyPin KPSS_V1_POLICY_FAKE =
      new ScoringPolicyPin(UUID.fromString("00000000-0000-4000-8000-00000000e9e1"), "e".repeat(64), 4, 2, 120);

  /** {@code BaselineTarget.KPSS_V1.examVersionId} (restated: this module never names a Preparation class). */
  public static final UUID KPSS_V1_EXAM_VERSION = UUID.fromString("c82f749e-1497-3b9b-b450-a541160f4f3f");

  private static final ObjectMapper JSON = new ObjectMapper();

  private W9eFixtures() {}

  /** One pinned question of the frozen fixture. */
  public record Pinned(
      String legacyItemId, UUID questionVersionId, UUID questionId, int publishSequence, String contentHash, String subject, String snapshotJson, List<UUID> optionIds, UUID correctOptionId) {}

  /** One W9-L item: the legacy id and the 0-based selected position in the stored option order ({@code null} = blank). */
  public record Item(String legacyItemId, Integer selectedPosition) {}

  /** One expected section of a W9-L attempt. */
  public record ExpectedSection(String subject, int correct, int wrong, int blank, String net) {}

  /** One W9-L grading attempt. */
  public record GradingAttempt(String key, List<Item> items, List<ExpectedSection> expected) {}

  /** The frozen pinned fixture, keyed by legacy id (fixture order). */
  public static Map<String, Pinned> pinned() {
    JsonNode root;
    try (InputStream in = W9eFixtures.class.getResourceAsStream(PINNED_RESOURCE)) {
      if (in == null) throw new IllegalStateException("missing test resource " + PINNED_RESOURCE);
      root = JSON.readTree(new String(in.readAllBytes(), StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    if (!"kpss-w9e-pinned-baseline-questions/v1".equals(root.get("format").asText())) throw new IllegalStateException("unknown fixture format");
    Map<String, Pinned> out = new LinkedHashMap<>();
    for (JsonNode q : root.get("questions")) {
      JsonNode s = q.get("snapshot");
      List<UUID> options = new ArrayList<>();
      for (JsonNode o : s.get("options")) options.add(UUID.fromString(o.get("id").asText()));
      out.put(
          q.get("legacyItemId").asText(),
          new Pinned(
              q.get("legacyItemId").asText(),
              UUID.fromString(q.get("questionVersionId").asText()),
              UUID.fromString(s.get("questionId").asText()),
              s.get("publishSequence").asInt(),
              q.get("contentHash").asText(),
              s.get("subject").asText(),
              s.toString(),
              options,
              UUID.fromString(q.get("correctOptionId").asText())));
    }
    if (out.size() != root.get("questionCount").asInt()) throw new IllegalStateException("questionCount disagrees with the list");
    return out;
  }

  /** W9-L's grading attempts, in file order. */
  public static List<GradingAttempt> gradingAttempts() {
    JsonNode root = readRepoJson(GRADING_FIXTURES);
    List<GradingAttempt> out = new ArrayList<>();
    for (JsonNode a : root.get("attempts")) {
      List<Item> items = new ArrayList<>();
      for (JsonNode i : a.get("items")) {
        JsonNode p = i.get("selectedPosition");
        items.add(new Item(i.get("legacyItemId").asText(), p == null || p.isNull() ? null : p.asInt()));
      }
      List<ExpectedSection> expected = new ArrayList<>();
      for (JsonNode s : a.get("expected").get("sections")) {
        expected.add(new ExpectedSection(s.get("subject").asText(), s.get("correct").asInt(), s.get("wrong").asInt(), s.get("blank").asInt(), s.get("net").asText()));
      }
      out.add(new GradingAttempt(a.get("key").asText(), items, expected));
    }
    if (out.isEmpty()) throw new IllegalStateException("W9-L carries no grading attempt");
    return out;
  }

  /** Inserts every fixture question as an Assessment-owned pinned row plus its grading key (owner connection). */
  public static void seedPinned(JdbcClient owner, Iterable<Pinned> questions) {
    for (Pinned p : questions) {
      owner.sql(
              "INSERT INTO assessment.pinned_question (question_version_id, question_id, publish_sequence, content_hash, subject,"
                  + " snapshot, pinned_at) VALUES (?, ?, ?, ?, ?, CAST(? AS jsonb), TIMESTAMPTZ '2026-11-18T00:00:00.000000Z')")
          .params(p.questionVersionId(), p.questionId(), p.publishSequence(), p.contentHash(), p.subject(), p.snapshotJson())
          .update();
      owner.sql(
              "INSERT INTO assessment.grading_key (question_version_id, content_hash, correct_option_id, pinned_at)"
                  + " VALUES (?, ?, ?, TIMESTAMPTZ '2026-11-18T00:00:00.000000Z')")
          .params(p.questionVersionId(), p.contentHash(), p.correctOptionId())
          .update();
    }
  }

  static JsonNode readRepoJson(String repoRelative) {
    try {
      return JSON.readTree(Files.readString(require(repoRelative), StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  static Path require(String repoRelative) {
    for (Path dir = Path.of("").toAbsolutePath(); dir != null; dir = dir.getParent()) {
      if (Files.isDirectory(dir.resolve("services/spring-platform")) && Files.isDirectory(dir.resolve("contracts"))) {
        Path file = dir.resolve(repoRelative);
        if (!Files.isRegularFile(file)) throw new IllegalStateException("required repo file missing: " + repoRelative);
        return file;
      }
    }
    throw new IllegalStateException("services/spring-platform not found above " + Path.of("").toAbsolutePath());
  }
}
