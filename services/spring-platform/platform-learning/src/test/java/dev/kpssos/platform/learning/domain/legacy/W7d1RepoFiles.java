package dev.kpssos.platform.learning.domain.legacy;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * W7-D1 test helper — reads repository files IN PLACE (the W0 fixtures, the conformance goldens, the TS mirrors) by
 * walking up from the working directory to the repository root, and classpath resources. A missing file FAILS the
 * test; nothing is skipped (WAVE7 T17).
 */
public final class W7d1RepoFiles {

  public static final ObjectMapper MAPPER = new ObjectMapper();

  private W7d1RepoFiles() {}

  /** The repository root: the nearest ancestor holding {@code contracts/conformance} and {@code src/test/migration}. */
  public static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null
        && !(Files.isDirectory(dir.resolve("contracts/conformance")) && Files.isDirectory(dir.resolve("src/test/migration")))) {
      dir = dir.getParent();
    }
    assertThat(dir).as("repository root (contracts/conformance + src/test/migration) above the working directory").isNotNull();
    return dir;
  }

  /** A repository file's text (repo-relative path). */
  public static String readText(String repoRelative) {
    Path file = repoRoot().resolve(repoRelative);
    assertThat(file).as(repoRelative).isRegularFile();
    try {
      return Files.readString(file);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** A repository JSON file (repo-relative path). */
  public static JsonNode readJson(String repoRelative) {
    try {
      return MAPPER.readTree(readText(repoRelative));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** A classpath JSON resource. */
  public static JsonNode readClasspathJson(String resource) {
    try (InputStream in = W7d1RepoFiles.class.getResourceAsStream(resource)) {
      assertThat(in).as("classpath resource " + resource).isNotNull();
      return MAPPER.readTree(in);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }
}
