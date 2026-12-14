package dev.kpssos.platform.planner.domain;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * W8-D test helper — reads repository files IN PLACE (the W8-C conformance golden, the W8-L legacy golden, the W8-Q
 * README) by walking up to the repository root, and classpath resources (the W8-Q corpus). A missing file FAILS the
 * test; nothing is skipped (WAVE8 T14 / T17 discipline).
 */
public final class W8dRepoFiles {

  public static final ObjectMapper MAPPER = new ObjectMapper();

  public static final String ROW_DIGEST_GOLDEN = "contracts/conformance/planner.row-digest.v1.golden.json";
  public static final String LEGACY_GOLDEN = "services/planner-api/src/__tests__/fixtures/w8-planner-legacy-golden.json";
  public static final String CORPUS_RESOURCE = "/w8q/planner-differential-corpus.json";
  public static final String CORPUS_README = "services/spring-platform/platform-planner/src/test/resources/w8q/README.md";

  private static volatile List<JsonNode> legacySteps;
  private static volatile JsonNode legacyFile;

  private W8dRepoFiles() {}

  /** The repository root: the nearest ancestor holding {@code contracts/conformance} and {@code services/planner-api}. */
  public static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null
        && !(Files.isDirectory(dir.resolve("contracts/conformance")) && Files.isDirectory(dir.resolve("services/planner-api")))) {
      dir = dir.getParent();
    }
    assertThat(dir).as("repository root above the working directory").isNotNull();
    return dir;
  }

  public static String readText(String repoRelative) {
    Path file = repoRoot().resolve(repoRelative);
    assertThat(file).as(repoRelative).isRegularFile();
    try {
      return Files.readString(file);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  public static JsonNode readJson(String repoRelative) {
    try {
      return MAPPER.readTree(readText(repoRelative));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  public static JsonNode readClasspathJson(String resource) {
    try (InputStream in = W8dRepoFiles.class.getResourceAsStream(resource)) {
      assertThat(in).as("classpath resource " + resource).isNotNull();
      return MAPPER.readTree(in);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /**
   * The W8-L golden's steps with every pool reference expanded (the TS {@code expandLegacyPlannerGolden}: an ARRAY
   * element that is a string starting with {@code #} is replaced by its pool entry, recursively).
   */
  public static List<JsonNode> legacySteps() {
    List<JsonNode> cached = legacySteps;
    if (cached != null) {
      return cached;
    }
    JsonNode file = legacyFile();
    assertThat(file.path("format").asText()).isEqualTo("w8-planner-legacy-golden/v1");
    JsonNode pool = file.get("pool");
    List<JsonNode> steps = new ArrayList<>();
    for (JsonNode s : file.get("steps")) {
      steps.add(expand(s, pool));
    }
    legacySteps = List.copyOf(steps);
    return legacySteps;
  }

  /** The W8-L learner id of a learner label ({@code A} / {@code B}). */
  public static String legacyLearner(String label) {
    return legacyFile().path("learners").path(label).asText();
  }

  private static JsonNode legacyFile() {
    JsonNode f = legacyFile;
    if (f == null) {
      f = readJson(LEGACY_GOLDEN);
      legacyFile = f;
    }
    return f;
  }

  public static JsonNode legacyStep(String idPrefix) {
    for (JsonNode s : legacySteps()) {
      if (s.path("id").asText().startsWith(idPrefix)) {
        return s;
      }
    }
    throw new AssertionError("W8-L golden has no step " + idPrefix);
  }

  public static JsonNode legacyStepBefore(String idPrefix) {
    List<JsonNode> steps = legacySteps();
    for (int i = 1; i < steps.size(); i++) {
      if (steps.get(i).path("id").asText().startsWith(idPrefix)) {
        return steps.get(i - 1);
      }
    }
    throw new AssertionError("W8-L golden has no step " + idPrefix + " after the first");
  }

  private static JsonNode expand(JsonNode node, JsonNode pool) {
    if (node.isArray()) {
      ArrayNode out = JsonNodeFactory.instance.arrayNode();
      for (JsonNode e : node) {
        if (e.isTextual() && e.textValue().startsWith("#")) {
          JsonNode ref = pool.get(e.textValue());
          assertThat(ref).as("W8-L pool reference " + e.textValue()).isNotNull();
          out.add(expand(ref, pool));
        } else {
          out.add(expand(e, pool));
        }
      }
      return out;
    }
    if (node.isObject()) {
      ObjectNode out = JsonNodeFactory.instance.objectNode();
      for (Iterator<Map.Entry<String, JsonNode>> it = node.fields(); it.hasNext(); ) {
        Map.Entry<String, JsonNode> e = it.next();
        out.set(e.getKey(), expand(e.getValue(), pool));
      }
      return out;
    }
    return node;
  }
}
