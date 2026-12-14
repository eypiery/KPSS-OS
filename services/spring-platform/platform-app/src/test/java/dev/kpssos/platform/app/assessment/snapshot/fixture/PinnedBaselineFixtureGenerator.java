package dev.kpssos.platform.app.assessment.snapshot.fixture;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.util.DefaultIndenter;
import com.fasterxml.jackson.core.util.DefaultPrettyPrinter;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectWriter;
import dev.kpssos.platform.questionbank.QuestionBankIdentity;
import dev.kpssos.platform.questionbank.delivery.AttemptServingQuestionSnapshot;
import dev.kpssos.platform.questionbank.delivery.DeliveryOption;
import dev.kpssos.platform.questionbank.derivation.DerivedQuestionArtifacts;
import dev.kpssos.platform.questionbank.derivation.SecureGradingArtifact;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.Function;

/**
 * W9-E frozen pinned-question fixture generator (WAVE9_EXECUTION_BRIEF §4 "W9-E", critic finding 4).
 *
 * <p>For every pool item that W9-L's grading fixtures ({@value #GRADING_FIXTURES}) use, the fixture holds {@code
 * legacyItemId → questionVersionId}, the attempt-serving snapshot exactly as {@link AttemptServingQuestionSnapshot#toJson()}
 * renders it (option order and option ids included), its {@code contentHash} and the secure {@code correctOptionId}. All of
 * it is deterministic from Question Bank identity: the MIGRATION_BASELINE question id is {@link
 * QuestionBankIdentity#legacyItemQuestionId}, the version is publish sequence 1, and option ids are position ids of the
 * stored (seeded-shuffle) order.
 *
 * <p>The generator only RENDERS: the artifacts come from a caller-supplied {@code derive} function. {@code
 * PinnedBaselineFixtureTest} supplies the real one (a fresh baseline import into PostgreSQL 17 plus {@code
 * QuestionArtifactDeriver#derive}) and asserts byte-equality with the committed file; that is the drift check. The
 * output is plain UTF-8 JSON, LF line endings, two-space indent, members in a fixed order, questions sorted by {@code
 * legacyItemId} in ordinal (UTF-16 code-unit) order.
 *
 * <p>It lives in {@code app.assessment.snapshot..}, the only composition package T12 lets reach Question Bank classes.
 * It is test code and is never on the attempt path: attempt-time code reads only Assessment's own pinned rows.
 */
public final class PinnedBaselineFixtureGenerator {

  /** The committed fixture, repo-relative (W9-E ownership row: {@code ASM/test/resources/w9e/**}). */
  public static final String FIXTURE =
      "services/spring-platform/platform-assessment/src/test/resources/w9e/pinned-baseline-questions.v1.json";

  /** W9-L's grading fixtures (read-only input; committed at 9b5eb1d). */
  public static final String GRADING_FIXTURES = "services/exams-api/src/__tests__/fixtures/w9-grading-fixtures.v1.json";

  /** The fixture format id. */
  public static final String FORMAT = "kpss-w9e-pinned-baseline-questions/v1";

  /** The pool revision the fixture is pinned to (W9-L's grading fixtures name the same). */
  public static final String POOL_REVISION = "rev-c46701e1";

  /** The pool resource, repo-relative. */
  public static final String POOL_RESOURCE =
      "services/spring-platform/platform-question-bank/src/main/resources/baseline/study-content-pool." + POOL_REVISION + ".json";

  private static final ObjectMapper JSON = new ObjectMapper();

  private PinnedBaselineFixtureGenerator() {}

  /** One pinned question of the fixture. */
  public record Entry(String legacyItemId, AttemptServingQuestionSnapshot snapshot, UUID correctOptionId) {

    public Entry {
      Objects.requireNonNull(legacyItemId, "legacyItemId");
      Objects.requireNonNull(snapshot, "snapshot");
      Objects.requireNonNull(correctOptionId, "correctOptionId");
    }

    /** Never prints content or the key. */
    @Override
    public String toString() {
      return "Entry[" + legacyItemId + "]";
    }
  }

  /** The MIGRATION_BASELINE version id (publish sequence 1) of a legacy pool item. */
  public static UUID versionIdOf(String legacyItemId) {
    return QuestionBankIdentity.questionVersionId(QuestionBankIdentity.legacyItemQuestionId(legacyItemId), 1);
  }

  /** Every distinct {@code legacyItemId} the grading fixtures use, in ordinal order. */
  public static List<String> legacyItemIds(JsonNode gradingFixtures) {
    TreeSet<String> ids = new TreeSet<>();
    JsonNode attempts = gradingFixtures.get("attempts");
    if (attempts == null || !attempts.isArray() || attempts.isEmpty()) {
      throw new IllegalStateException("the grading fixtures carry no attempts");
    }
    for (JsonNode attempt : attempts) {
      for (JsonNode item : attempt.get("items")) {
        String id = item.get("legacyItemId").asText();
        if (id.isEmpty()) throw new IllegalStateException("a grading fixture item has no legacyItemId");
        ids.add(id);
      }
    }
    return List.copyOf(ids);
  }

  /**
   * Derives every entry through {@code derive}. A missing version, a version id that is not the deterministic one, or
   * a grading key that names no option of the snapshot fails closed.
   */
  public static List<Entry> entries(List<String> legacyItemIds, Function<UUID, Optional<DerivedQuestionArtifacts>> derive) {
    List<Entry> out = new ArrayList<>(legacyItemIds.size());
    for (String legacyItemId : legacyItemIds) {
      UUID versionId = versionIdOf(legacyItemId);
      DerivedQuestionArtifacts d =
          derive.apply(versionId).orElseThrow(() -> new IllegalStateException("no published version for pool item " + legacyItemId));
      AttemptServingQuestionSnapshot snapshot = d.attemptSnapshot();
      SecureGradingArtifact grading = d.grading();
      if (!snapshot.questionVersionId().equals(versionId) || !grading.questionVersionId().equals(versionId)) {
        throw new IllegalStateException("derived artifacts of " + legacyItemId + " belong to another version");
      }
      if (!snapshot.contentHash().equals(grading.contentHash())) {
        throw new IllegalStateException("snapshot and grading key of " + legacyItemId + " disagree on the content hash");
      }
      boolean named = false;
      for (DeliveryOption o : snapshot.options()) named |= o.id().equals(grading.correctOptionId());
      if (!named) throw new IllegalStateException("the grading key of " + legacyItemId + " names no option of its snapshot");
      out.add(new Entry(legacyItemId, snapshot, grading.correctOptionId()));
    }
    return out;
  }

  /**
   * The fixture text.
   *
   * @param poolSha256 lowercase hex sha256 of the pool resource bytes
   * @param generatedAtHead the commit the file was generated at (recorded provenance; the drift check passes the value
   *     the committed file records)
   */
  public static String render(List<Entry> entries, String poolSha256, String generatedAtHead) {
    Objects.requireNonNull(poolSha256, "poolSha256");
    Objects.requireNonNull(generatedAtHead, "generatedAtHead");
    Map<String, Object> pool = new LinkedHashMap<>();
    pool.put("revision", POOL_REVISION);
    pool.put("resource", POOL_RESOURCE);
    pool.put("sha256", poolSha256);
    Map<String, Object> provenance = new LinkedHashMap<>();
    provenance.put("pool", pool);
    provenance.put("gradingFixtures", GRADING_FIXTURES);
    provenance.put(
        "importer",
        "dev.kpssos.platform.questionbank.baseline.BaselineQuestionImporter (MIGRATION_BASELINE, publish sequence 1)");
    provenance.put("deriver", "dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver#derive");
    provenance.put("generator", PinnedBaselineFixtureGenerator.class.getName());
    provenance.put("driftCheck", "dev.kpssos.platform.app.assessment.snapshot.fixture.PinnedBaselineFixtureTest");
    provenance.put("generatedAtHead", generatedAtHead);
    provenance.put(
        "identity",
        "questionVersionId = QuestionBankIdentity.questionVersionId(legacyItemQuestionId(legacyItemId), 1); option ids ="
            + " QuestionBankIdentity.optionId(questionVersionId, position) over the stored option order");

    List<Map<String, Object>> questions = new ArrayList<>(entries.size());
    String previous = null;
    for (Entry e : entries) {
      if (previous != null && previous.compareTo(e.legacyItemId()) >= 0) {
        throw new IllegalStateException("entries must be sorted by legacyItemId and distinct");
      }
      previous = e.legacyItemId();
      Map<String, Object> q = new LinkedHashMap<>();
      q.put("legacyItemId", e.legacyItemId());
      q.put("questionVersionId", e.snapshot().questionVersionId().toString());
      q.put("contentHash", e.snapshot().contentHash());
      q.put("correctOptionId", e.correctOptionId().toString());
      q.put("snapshot", e.snapshot().toJson());
      questions.add(q);
    }
    Map<String, Object> root = new LinkedHashMap<>();
    root.put("format", FORMAT);
    root.put("provenance", provenance);
    root.put("questionCount", questions.size());
    root.put("questions", questions);
    DefaultPrettyPrinter printer = new DefaultPrettyPrinter().withObjectIndenter(new DefaultIndenter("  ", "\n"));
    printer = printer.withArrayIndenter(new DefaultIndenter("  ", "\n"));
    ObjectWriter writer = JSON.writer(printer);
    try {
      return writer.writeValueAsString(root) + "\n";
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("cannot render the pinned fixture", e);
    }
  }

  /** Lowercase hex sha256 of {@code bytes}. */
  public static String sha256Hex(byte[] bytes) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    } catch (NoSuchAlgorithmException impossible) {
      throw new IllegalStateException("SHA-256 is a mandatory JDK algorithm", impossible);
    }
  }

  /** The repository root (the parent of {@code services/}); FAILS when not found, never skips. */
  public static Path repoRoot() {
    for (Path dir = Path.of("").toAbsolutePath(); dir != null; dir = dir.getParent()) {
      if (Files.isDirectory(dir.resolve("services/spring-platform")) && Files.isDirectory(dir.resolve("contracts"))) {
        return dir;
      }
    }
    throw new IllegalStateException("services/spring-platform not found above " + Path.of("").toAbsolutePath());
  }

  /** A required repo file; a missing one FAILS. */
  public static Path require(String repoRelative) {
    Path file = repoRoot().resolve(repoRelative);
    if (!Files.isRegularFile(file)) throw new IllegalStateException("required repo file missing: " + repoRelative);
    return file;
  }

  /** The bytes of a required repo file. */
  public static byte[] readBytes(String repoRelative) {
    try {
      return Files.readAllBytes(require(repoRelative));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** A required repo JSON file. */
  public static JsonNode readJson(String repoRelative) {
    try {
      return JSON.readTree(new String(readBytes(repoRelative), StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }
}
