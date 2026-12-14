package dev.kpssos.platform.app.assessment.parity;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * W9-R — records, under {@code target/w9r/}, platform-app's resolved TEST classpath and the JVM that ran this build, so
 * {@code scripts/assessment/run-parity.ts} (and W9-X's cross-runtime e2e) can launch {@link AssessmentParityCli}
 * without invoking Maven itself (the W7-K / W8-K precedent).
 */
class AssessmentParityClasspathExportTest {

  static final Path OUT = Path.of("target", "w9r");

  @Test
  void records_the_test_classpath_for_the_parity_launcher() throws Exception {
    String classpath = System.getProperty("surefire.test.class.path");
    if (classpath == null || classpath.isBlank()) {
      classpath = System.getProperty("java.class.path");
    }
    List<String> entries = Arrays.stream(classpath.split(File.pathSeparator)).filter(e -> !e.isBlank()).toList();
    assertThat(entries).as("the resolved main classes").anyMatch(e -> e.replace(File.separatorChar, '/').endsWith("platform-app/target/classes"));
    assertThat(entries).as("platform-assessment on the classpath").anyMatch(e -> e.replace(File.separatorChar, '/').contains("platform-assessment"));
    Files.createDirectories(OUT);
    Files.writeString(OUT.resolve("classpath.txt"), String.join(File.pathSeparator, entries), StandardCharsets.UTF_8);
    Files.writeString(OUT.resolve("java-home.txt"), System.getProperty("java.home"), StandardCharsets.UTF_8);
    assertThat(OUT.resolve("classpath.txt")).exists();
    assertThat(Class.forName(AssessmentParityCli.class.getName())).isNotNull();
  }
}
