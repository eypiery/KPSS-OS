package dev.kpssos.platform;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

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

  @Test
  void mainSourcesAndResourcesAreFreeOfForbiddenTokens() throws IOException {
    Path moduleRoot = Path.of("").toAbsolutePath();
    // Run from either the reactor root or a module dir.
    List<Path> roots = new ArrayList<>();
    for (String module :
        List.of(
            "platform-foundation",
            "platform-account",
            "platform-curriculum",
            "platform-exam-catalog",
            "platform-preparation",
            "platform-knowledge-engine",
            "platform-question-bank",
            "platform-app")) {
      roots.add(moduleRoot.resolve(module + "/src/main"));
      roots.add(moduleRoot.resolve("../" + module + "/src/main"));
    }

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
            if (content.contains(token)) {
              hits.add(file + " :: " + token);
            }
          }
        }
      }
    }
    assertThat(scanned).as("source scan found files").isGreaterThan(0);
    assertThat(hits).as("forbidden tokens in committed main sources").isEmpty();
  }
}
