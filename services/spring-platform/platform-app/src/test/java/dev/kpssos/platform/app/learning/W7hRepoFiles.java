package dev.kpssos.platform.app.learning;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Repo-relative file access for W7-H tests: walks up from the working directory to {@code services/spring-platform} and
 * resolves paths against the repository root. A missing anchor or file FAILS (never skips, T17).
 */
final class W7hRepoFiles {

  private W7hRepoFiles() {}

  /** The repository root (the parent of {@code services/}). */
  static Path repoRoot() {
    for (Path dir = Path.of("").toAbsolutePath(); dir != null; dir = dir.getParent()) {
      if (Files.isDirectory(dir.resolve("services/spring-platform")) && Files.isDirectory(dir.resolve("contracts"))) {
        return dir;
      }
    }
    throw new IllegalStateException("services/spring-platform not found above " + Path.of("").toAbsolutePath());
  }

  static Path require(String repoRelative) {
    Path file = repoRoot().resolve(repoRelative);
    if (!Files.isRegularFile(file)) throw new IllegalStateException("required repo file missing: " + repoRelative);
    return file;
  }

  static String read(String repoRelative) {
    try {
      return Files.readString(require(repoRelative), StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** The W7-C baseline golden. */
  static final String BASELINE_GOLDEN = "contracts/conformance/progress.get-learning-baseline.v1.golden.json";
}
