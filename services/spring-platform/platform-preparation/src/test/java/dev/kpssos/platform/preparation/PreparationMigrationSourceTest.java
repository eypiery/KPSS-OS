package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * A static scan of the committed V011 SQL (no database needed): Preparation's migration must not
 * touch any other context's schema or any legacy learner-state table, must not reference an
 * identity table, and must contain no business data. Comment lines are excluded — the header
 * legitimately NAMES what it does not own.
 */
class PreparationMigrationSourceTest {

  private static Path v011() throws IOException {
    try (var files = Files.list(MigrationInventory.directory())) {
      return files.filter(p -> p.getFileName().toString().startsWith("V011__")).findFirst().orElseThrow();
    }
  }

  private static String executableSql() throws IOException {
    StringBuilder out = new StringBuilder();
    for (String line : Files.readAllLines(v011(), StandardCharsets.UTF_8)) {
      if (!line.stripLeading().startsWith("--")) out.append(line).append('\n');
    }
    return out.toString();
  }

  @Test
  void v011_is_the_preparation_provisioning_migration() throws IOException {
    assertThat(v011().getFileName().toString()).isEqualTo("V011__provision_preparation.sql");
  }

  @Test
  void the_migration_references_no_other_context_schema_and_no_identity_table() throws IOException {
    String sql = executableSql();
    for (String forbidden : List.of("curriculum_registry", "exam_catalog", "account_lifecycle", "auth.users", "public.")) {
      assertThat(sql).as("V011 must not reference '%s'", forbidden).doesNotContain(forbidden);
    }
  }

  /** Learning / Planner / Assessment data is a later wave's: V011 creates, alters, reads and re-keys none of it. */
  @Test
  void the_migration_touches_no_legacy_learner_state_table() throws IOException {
    String sql = executableSql();
    for (String legacy :
        List.of(
            "study_sessions",
            "sr_reviews",
            "wrong_answers",
            "user_topic_progress",
            "sr_items",
            "program_days",
            "tasks",
            "exam_subject_results",
            "exam_topic_results",
            "subjects",
            "topics")) {
      assertThat(Pattern.compile("\\b" + legacy + "\\b").matcher(sql).find()).as("V011 must not mention '%s'", legacy).isFalse();
    }
  }

  @Test
  void the_migration_adds_no_business_rows_and_no_cross_schema_foreign_key() throws IOException {
    String sql = executableSql();

    // the only INSERT-like DML permitted is none: no INSERT INTO / UPDATE / DELETE statement at all
    assertThat(Pattern.compile("(?im)^\\s*(INSERT\\s+INTO|UPDATE\\s+\\w|DELETE\\s+FROM)").matcher(sql).find())
        .as("V011 is schema only — the baseline is an application-level workflow, never migration DML")
        .isFalse();

    // every REFERENCES target is inside the preparation schema
    var refs = Pattern.compile("(?i)REFERENCES\\s+([\\w.]+)").matcher(sql);
    int found = 0;
    while (refs.find()) {
      found++;
      assertThat(refs.group(1)).startsWith("preparation.");
    }
    assertThat(found).as("the same-context composite foreign keys exist").isGreaterThanOrEqualTo(2);
  }

  @Test
  void the_migration_creates_no_unique_constraint_on_user_id_alone() throws IOException {
    String sql = executableSql();

    assertThat(Pattern.compile("(?i)UNIQUE\\s*\\(\\s*user_id\\s*\\)").matcher(sql).find()).isFalse();
    assertThat(Pattern.compile("(?i)user_id\\s+UUID[^,\\n]*\\bUNIQUE\\b").matcher(sql).find()).isFalse();
  }
}
