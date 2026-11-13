package dev.kpssos.platform.knowledgeengine.parity;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * W5-I — records, under {@code target/w5i-e2e/}, the module's resolved TEST classpath and the JVM that ran this build,
 * so the vitest cross-runtime e2e ({@code src/test/w5-ke-shadow-e2e.test.ts}) can launch {@link KeShadowE2EDriver} and
 * the operator entry point {@link KeParityCli} without invoking Maven itself (no pom change, no exec plugin). Build
 * output only (never committed); a missing file makes the e2e SKIP with that reason.
 */
class KeShadowE2EClasspathExportTest {

  static final Path OUT = Path.of("target", "w5i-e2e");

  @Test
  void records_the_test_classpath_for_the_cross_runtime_e2e() throws Exception {
    String classpath = System.getProperty("surefire.test.class.path");
    if (classpath == null || classpath.isBlank()) {
      classpath = System.getProperty("java.class.path");
    }
    List<String> entries = Arrays.stream(classpath.split(File.pathSeparator)).filter(e -> !e.isBlank()).toList();
    assertThat(entries).as("the resolved test classpath").anyMatch(e -> e.replace('\\', '/').endsWith("platform-knowledge-engine/target/test-classes"));
    assertThat(entries).as("the resolved main classes").anyMatch(e -> e.replace('\\', '/').endsWith("platform-knowledge-engine/target/classes"));
    Files.createDirectories(OUT);
    Files.writeString(OUT.resolve("classpath.txt"), String.join(File.pathSeparator, entries), StandardCharsets.UTF_8);
    Files.writeString(OUT.resolve("java-home.txt"), System.getProperty("java.home"), StandardCharsets.UTF_8);
    assertThat(OUT.resolve("classpath.txt")).exists();
  }
}
