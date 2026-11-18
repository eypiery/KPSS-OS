package dev.kpssos.platform.learning.shadow;

import java.nio.file.Files;
import java.nio.file.Path;

/** Repo-relative file access for W7-F tests: walks up from the working directory; fails (never skips) when absent. */
final class W7fRepoFiles {

  private W7fRepoFiles() {}

  /** The repository root (the directory holding {@code contracts/schema}). */
  static Path root() {
    Path dir = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    for (Path p = dir; p != null; p = p.getParent()) {
      if (Files.isDirectory(p.resolve("contracts/schema")) && Files.isDirectory(p.resolve("services/spring-platform"))) {
        return p;
      }
    }
    throw new IllegalStateException("repository root (contracts/schema) not found above " + dir);
  }

  static Path schema(String relative) {
    Path p = root().resolve("contracts/schema").resolve(relative);
    if (!Files.isRegularFile(p)) {
      throw new IllegalStateException("schema file missing: " + p);
    }
    return p;
  }

  static Path conformance(String name) {
    Path p = root().resolve("contracts/conformance").resolve(name);
    if (!Files.isRegularFile(p)) {
      throw new IllegalStateException("conformance file missing: " + p);
    }
    return p;
  }
}
