package dev.kpssos.platform.foundation.testsupport;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;

/**
 * Reads the REAL committed {@code V<nnn>__*.sql} migration file set directly off disk — the
 * single source of truth every module's migration test should assert against, instead of a
 * hardcoded count (MIGRATION-INVENTORY TEST POLICY, Wave 3 W3-C: a fixed count goes stale on
 * every legitimate new-bounded-context provisioning migration — the repository already corrected
 * this class of drift once, for V009/V010; this class exists so it never has to again).
 *
 * <p>Works from either the reactor root or any module directory — it tries both {@code
 * platform-foundation/src/main/resources/db/migration} (reactor root) and {@code
 * src/main/resources/db/migration}) (run from inside platform-foundation itself).
 */
public final class MigrationInventory {

  private MigrationInventory() {}

  /** The committed {@code db/migration} directory. */
  public static Path directory() {
    return locate();
  }

  /** Sorted committed migration file names (e.g. {@code "V001__foundation_baseline.sql"}, ...). */
  public static List<String> fileNames() {
    Path dir = locate();
    try (Stream<Path> files = Files.list(dir)) {
      return files
          .map(p -> p.getFileName().toString())
          .filter(n -> n.startsWith("V") && n.endsWith(".sql"))
          .sorted()
          .toList();
    } catch (IOException e) {
      throw new UncheckedIOException("failed to list the committed migration directory: " + dir, e);
    }
  }

  /** The count of committed migration files — what a fresh database migration should apply. */
  public static int count() {
    return fileNames().size();
  }

  /** Parsed {@code V<nnn>} version numbers, ascending — asserts strictly monotonic/contiguous callers care about separately. */
  public static List<Integer> versionNumbers() {
    return fileNames().stream().map(MigrationInventory::parseVersion).sorted().toList();
  }

  /** The highest committed version, zero-padded to 3 digits (e.g. {@code "010"}) — Flyway's {@code targetSchemaVersion} form. */
  public static String headVersionPadded() {
    int max = versionNumbers().stream().mapToInt(Integer::intValue).max().orElseThrow();
    return String.format("%03d", max);
  }

  private static int parseVersion(String fileName) {
    // "V010__provision_exam_catalog.sql" -> 10
    String digits = fileName.substring(1, fileName.indexOf("__"));
    return Integer.parseInt(digits);
  }

  private static Path locate() {
    Path here = Path.of("").toAbsolutePath();
    for (Path candidate :
        List.of(
            here.resolve("src/main/resources/db/migration"),
            here.resolve("platform-foundation/src/main/resources/db/migration"),
            here.resolve("../platform-foundation/src/main/resources/db/migration"))) {
      if (Files.isDirectory(candidate)) {
        return candidate;
      }
    }
    throw new IllegalStateException("could not locate the committed migration directory from " + here);
  }
}
