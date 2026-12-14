package dev.kpssos.platform.planner.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * W8-F test helper — reads repository files IN PLACE (the W8-C schemas and conformance goldens) by walking up to the
 * repository root. A missing file FAILS the test; nothing is skipped (WAVE8 T14 / T17 discipline).
 */
final class W8fRepoFiles {

  static final ObjectMapper MAPPER = new ObjectMapper();

  static final String TASK_GOLDEN = "contracts/conformance/planner.task-state-changed.v1.golden.json";
  static final String DAY_GOLDEN = "contracts/conformance/planner.program-day-state-changed.v1.golden.json";
  static final String TASK_MAX_SIZE_GOLDEN = "contracts/conformance/planner.task-state-changed.v1.max-size.golden.json";
  static final String DAY_MAX_SIZE_GOLDEN = "contracts/conformance/planner.program-day-state-changed.v1.max-size.golden.json";

  private W8fRepoFiles() {}

  /** The repository root: the nearest ancestor holding {@code contracts/schema} and {@code services/planner-api}. */
  static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null && !(Files.isDirectory(dir.resolve("contracts/schema")) && Files.isDirectory(dir.resolve("services/planner-api")))) {
      dir = dir.getParent();
    }
    assertThat(dir).as("repository root above the working directory").isNotNull();
    return dir;
  }

  static JsonNode readJson(String repoRelative) {
    Path file = repoRoot().resolve(repoRelative);
    assertThat(file).as(repoRelative).isRegularFile();
    try {
      return MAPPER.readTree(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  static JsonNode schema(String schemaFile) {
    return readJson("contracts/schema/" + schemaFile);
  }
}
