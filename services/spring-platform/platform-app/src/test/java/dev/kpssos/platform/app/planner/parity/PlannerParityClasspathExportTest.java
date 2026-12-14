package dev.kpssos.platform.app.planner.parity;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * W8-K — records, under {@code target/w8k/}, platform-app's resolved TEST classpath and the JVM that ran this build, so
 * {@code scripts/planner/run-parity.ts} (and W8-X's cross-runtime e2e) can launch {@link PlannerParityCli} without invoking
 * Maven itself (the W7-K {@code LearningParityClasspathExportTest} precedent). Build output only (never committed); a
 * missing record makes the launcher FAIL, never skip (T17).
 */
class PlannerParityClasspathExportTest {

  static final Path OUT = Path.of("target", "w8k");

  @Test
  void records_the_test_classpath_for_the_parity_launcher() throws Exception {
    String classpath = System.getProperty("surefire.test.class.path");
    if (classpath == null || classpath.isBlank()) {
      classpath = System.getProperty("java.class.path");
    }
    List<String> entries = Arrays.stream(classpath.split(File.pathSeparator)).filter(e -> !e.isBlank()).toList();
    assertThat(entries).as("the resolved main classes").anyMatch(e -> e.replace(File.separatorChar, '/').endsWith("platform-app/target/classes"));
    assertThat(entries).as("platform-planner on the classpath").anyMatch(e -> e.replace(File.separatorChar, '/').contains("platform-planner"));
    Files.createDirectories(OUT);
    Files.writeString(OUT.resolve("classpath.txt"), String.join(File.pathSeparator, entries), StandardCharsets.UTF_8);
    Files.writeString(OUT.resolve("java-home.txt"), System.getProperty("java.home"), StandardCharsets.UTF_8);
    assertThat(OUT.resolve("classpath.txt")).exists();
    assertThat(Class.forName(PlannerParityCli.class.getName())).isNotNull();
  }
}
