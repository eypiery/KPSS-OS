package dev.kpssos.platform;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * A source-tree scan for tokens that must never appear in the committed Spring runtime
 * (foundation + business contexts): no Supabase admin credential, no learner-data migration
 * baseline, no Knowledge Engine role coupling, no later-wave business context. Complements
 * the ArchUnit bytecode rules with a literal-string check.
 *
 * <p>Wave 2 W2-B: {@code AccountStanding} is now a legitimate Account Lifecycle domain type,
 * so it is no longer forbidden; {@code ke_role} / {@code keRole} are added (Knowledge Engine
 * roles stay a Wave-5 concern), and {@code platform-account/src/main} joins the scan.
 *
 * <p>Wave 5 W5-A: {@code platform-knowledge-engine/src/main} joins the scan. The authoring role
 * tokens stay forbidden there too (brief C11 / T2): the Spring mirror table is named
 * {@code knowledge_engine_role_grant} and the Core role enum is mirrored as text + CHECK, so
 * neither literal is ever needed in Spring sources or migration SQL.
 *
 * <p>Wave 5 W5-K: {@code platform-question-bank/src/main} joins the scan (the Question Bank keeps
 * its own {@code question_bank_role_grant} log, decision D4 — no Knowledge Engine role coupling).
 *
 * <p>Wave 7 W7-A (WAVE7_EXECUTION_BRIEF §1 C19, D-W7-11): {@code platform-learning/src/main} joins the scan. The two
 * Learning aggregate-name tokens ({@code PreparationProgress}, {@code GlobalLearnerKnowledge}) are allowed ONLY under
 * {@code platform-learning/src/main} and {@code platform-app/src/main/java/dev/kpssos/platform/app/learning/} (the
 * composition must name {@code PreparationProgressStore}); every other token stays forbidden there too, and both tokens
 * stay forbidden in every other scanned root — V019 in the non-exempt {@code platform-foundation/src/main} included.
 *
 * <p>Wave 8 W8-A (WAVE8_EXECUTION_BRIEF §4 W8-A): {@code platform-planner/src/main} joins the scan with no exemption —
 * every token, the two Learning aggregate-name tokens included, stays forbidden there.
 *
 * <p>Wave 9 W9-A (WAVE9_EXECUTION_BRIEF §4 W9-A): {@code platform-assessment/src/main} joins the scan with no exemption
 * either.
 */
class NoForbiddenSourceTokensTest {

  private static final List<String> FORBIDDEN_IN_MAIN =
      List.of(
          "SUPABASE_SERVICE_ROLE",
          "SERVICE_ROLE_KEY",
          "supabaseServiceRole",
          "createAdminClient",
          "ke_role",
          "keRole",
          "PreparationProgress",
          "GlobalLearnerKnowledge",
          "hibernate.hbm2ddl",
          "spring.jpa.hibernate.ddl-auto",
          "queryAnySchema",
          "acrossSchemas",
          "anyContextTable",
          // Wave 2 W2-B — the canonical AccountStanding vocabulary is
          // active/suspended/pending_deletion/terminated (W2-A). No hallucinated drift state.
          "DECOMMISSION",
          "'LOCKED'");

  /** The Learning aggregate-name tokens: forbidden everywhere except {@link #LEARNING_TOKEN_ROOTS} (D-W7-11). */
  static final Set<String> LEARNING_AGGREGATE_TOKENS = Set.of("PreparationProgress", "GlobalLearnerKnowledge");

  /** The only roots (forward-slash path fragments) where {@link #LEARNING_AGGREGATE_TOKENS} may appear. */
  static final List<String> LEARNING_TOKEN_ROOTS =
      List.of("/platform-learning/src/main/", "/platform-app/src/main/java/dev/kpssos/platform/app/learning/");

  /** The scanned modules' {@code src/main} roots (relative to the reactor root). */
  static final List<String> SCANNED_MODULES =
      List.of(
          "platform-foundation",
          "platform-account",
          "platform-curriculum",
          "platform-exam-catalog",
          "platform-preparation",
          "platform-knowledge-engine",
          "platform-question-bank",
          "platform-learning",
          "platform-planner",
          "platform-assessment",
          "platform-app");

  /** True iff {@code token} is allowed in {@code file} (only the Learning aggregate tokens, only under their roots). */
  static boolean exempt(Path file, String token) {
    if (!LEARNING_AGGREGATE_TOKENS.contains(token)) {
      return false;
    }
    String normalized = file.toAbsolutePath().normalize().toString().replace('\\', '/');
    return LEARNING_TOKEN_ROOTS.stream().anyMatch(normalized::contains);
  }

  /** Scans every existing root: the number of files scanned and every non-exempt token hit. */
  static ScanResult scan(List<Path> roots) throws IOException {
    List<String> hits = new ArrayList<>();
    int scanned = 0;
    for (Path root : roots) {
      if (!Files.isDirectory(root)) {
        continue;
      }
      try (Stream<Path> files = Files.walk(root)) {
        for (Path file : (Iterable<Path>) files.filter(Files::isRegularFile)::iterator) {
          String name = file.getFileName().toString().toLowerCase(Locale.ROOT);
          if (!(name.endsWith(".java") || name.endsWith(".yml") || name.endsWith(".yaml")
              || name.endsWith(".sql") || name.endsWith(".xml") || name.endsWith(".properties"))) {
            continue;
          }
          scanned++;
          String content = Files.readString(file);
          for (String token : FORBIDDEN_IN_MAIN) {
            if (content.contains(token) && !exempt(file, token)) {
              hits.add(file + " :: " + token);
            }
          }
        }
      }
    }
    return new ScanResult(scanned, hits);
  }

  record ScanResult(int scanned, List<String> hits) {}

  @Test
  void mainSourcesAndResourcesAreFreeOfForbiddenTokens() throws IOException {
    Path moduleRoot = Path.of("").toAbsolutePath();
    // Run from either the reactor root or a module dir.
    List<Path> roots = new ArrayList<>();
    for (String module : SCANNED_MODULES) {
      roots.add(moduleRoot.resolve(module + "/src/main"));
      roots.add(moduleRoot.resolve("../" + module + "/src/main"));
    }

    ScanResult result = scan(roots);
    assertThat(result.scanned()).as("source scan found files").isGreaterThan(0);
    assertThat(result.hits()).as("forbidden tokens in committed main sources").isEmpty();
    // W7-A: the Learning module is actually part of the scan (a missing root would make its exemption vacuous)
    assertThat(roots.stream().anyMatch(r -> Files.isDirectory(r) && r.normalize().toString().replace('\\', '/').endsWith("platform-learning/src/main")))
        .as("platform-learning/src/main is scanned")
        .isTrue();
    // W8-A: the Planner module is part of the scan too (a missing root would make the scan of it vacuous)
    assertThat(roots.stream().anyMatch(r -> Files.isDirectory(r) && r.normalize().toString().replace('\\', '/').endsWith("platform-planner/src/main")))
        .as("platform-planner/src/main is scanned")
        .isTrue();
    // W9-A: the Assessment module is part of the scan too
    assertThat(roots.stream().anyMatch(r -> Files.isDirectory(r) && r.normalize().toString().replace('\\', '/').endsWith("platform-assessment/src/main")))
        .as("platform-assessment/src/main is scanned")
        .isTrue();
  }

  /** W9-A bite case: the Assessment root is scanned without any exemption. */
  @Test
  void theAssessmentRootHasNoExemption(@TempDir Path tmp) throws IOException {
    write(tmp, "platform-assessment/src/main/java/dev/kpssos/platform/assessment/Bad.java", "class Bad { GlobalLearnerKnowledge k; }");
    write(tmp, "platform-assessment/src/main/resources/db/x.sql", "-- createAdminClient");
    write(tmp, "platform-assessment/src/main/java/dev/kpssos/platform/assessment/Good.java", "class Good { }");
    ScanResult result = scan(List.of(tmp.resolve("platform-assessment/src/main")));
    assertThat(result.scanned()).isEqualTo(3);
    assertThat(result.hits())
        .hasSize(2)
        .anySatisfy(h -> assertThat(h).contains("Bad.java").endsWith(":: GlobalLearnerKnowledge"))
        .anySatisfy(h -> assertThat(h).contains("x.sql").endsWith(":: createAdminClient"));
    assertThat(SCANNED_MODULES).contains("platform-assessment");
  }

  /** W8-A bite case: the Planner root is scanned without any exemption (a Learning aggregate token fails there). */
  @Test
  void thePlannerRootHasNoExemption(@TempDir Path tmp) throws IOException {
    write(tmp, "platform-planner/src/main/java/dev/kpssos/platform/planner/Bad.java", "class Bad { PreparationProgressStore s; }");
    write(tmp, "platform-planner/src/main/resources/db/x.sql", "-- SUPABASE_SERVICE_ROLE");
    write(tmp, "platform-planner/src/main/java/dev/kpssos/platform/planner/Good.java", "class Good { }");
    ScanResult result = scan(List.of(tmp.resolve("platform-planner/src/main")));
    assertThat(result.scanned()).isEqualTo(3);
    assertThat(result.hits())
        .hasSize(2)
        .anySatisfy(h -> assertThat(h).contains("Bad.java").endsWith(":: PreparationProgress"))
        .anySatisfy(h -> assertThat(h).contains("x.sql").endsWith(":: SUPABASE_SERVICE_ROLE"));
    assertThat(SCANNED_MODULES).contains("platform-planner");
  }

  /**
   * W7-A bite case (D-W7-11): the Learning aggregate tokens pass only under the two exempt roots; the same tokens fail in
   * every other scanned root (an {@code app.curriculum} class, a foundation migration), and every OTHER forbidden token
   * still fails inside the exempt roots.
   */
  @Test
  void theLearningAggregateTokensAreExemptOnlyUnderTheLearningRoots(@TempDir Path tmp) throws IOException {
    write(tmp, "platform-learning/src/main/java/dev/kpssos/platform/learning/store/X.java", "interface X { PreparationProgressStore s(); }");
    write(tmp, "platform-learning/src/main/java/dev/kpssos/platform/learning/Y.java", "class Y { GlobalLearnerKnowledge k; }");
    write(tmp, "platform-app/src/main/java/dev/kpssos/platform/app/learning/Z.java", "class Z { PreparationProgressStore s; }");
    write(tmp, "platform-app/src/main/java/dev/kpssos/platform/app/curriculum/Bad.java", "class Bad { PreparationProgressStore s; }");
    write(tmp, "platform-app/src/main/java/dev/kpssos/platform/app/learningx/Bad2.java", "class Bad2 { GlobalLearnerKnowledge k; }");
    write(tmp, "platform-foundation/src/main/resources/db/migration/V999__bad.sql", "-- GlobalLearnerKnowledge");
    write(tmp, "platform-learning/src/main/java/dev/kpssos/platform/learning/Bad3.java", "class Bad3 { String r = \"ke_role\"; }");
    write(tmp, "platform-learning/src/main/resources/application-bad.yml", "x: SUPABASE_SERVICE_ROLE");

    List<Path> roots = new ArrayList<>();
    for (String module : SCANNED_MODULES) {
      roots.add(tmp.resolve(module + "/src/main"));
    }
    ScanResult result = scan(roots);

    assertThat(result.scanned()).isEqualTo(8);
    assertThat(result.hits())
        .hasSize(5)
        .anySatisfy(h -> assertThat(h).contains("Bad.java").endsWith(":: PreparationProgress"))
        .anySatisfy(h -> assertThat(h).contains("Bad2.java").endsWith(":: GlobalLearnerKnowledge"))
        .anySatisfy(h -> assertThat(h).contains("V999__bad.sql").endsWith(":: GlobalLearnerKnowledge"))
        .anySatisfy(h -> assertThat(h).contains("Bad3.java").endsWith(":: ke_role"))
        .anySatisfy(h -> assertThat(h).contains("application-bad.yml").endsWith(":: SUPABASE_SERVICE_ROLE"))
        .noneSatisfy(h -> assertThat(h).containsAnyOf("X.java", "Y.java", "Z.java"));
  }

  private static void write(Path root, String relative, String content) throws IOException {
    Path file = root.resolve(relative);
    Files.createDirectories(file.getParent());
    Files.writeString(file, content);
  }
}
