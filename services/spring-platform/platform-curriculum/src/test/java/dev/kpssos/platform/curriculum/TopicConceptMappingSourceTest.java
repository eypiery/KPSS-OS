package dev.kpssos.platform.curriculum;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * A static scan (no database) of what W3-E committed. It proves, mechanically and independently of any
 * runtime test: V012 is schema-only and owns nothing outside {@code curriculum_registry}; {@code
 * concept_id} appears in exactly one table and is never a foreign key; the link key is many-to-many; no
 * Learning-owned table is touched; and NO real Concept id is committed anywhere (every UUID literal in a
 * mapping/concept test is obviously synthetic or an independently computed golden identity).
 */
class TopicConceptMappingSourceTest {

  private static final Pattern UUID_LITERAL =
      Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

  /** The only NON-synthetic-looking UUID literals allowed: golden artifact ids computed by an independent implementation. */
  private static final Set<String> GOLDEN_ARTIFACT_IDS =
      Set.of("242f68cf-41e8-39ce-bbce-a817dbd7a3df", "193fc086-f3f6-3b02-8e78-b5bfec896dae", "5b8dbb87-72e2-3c25-be1b-7e277887ed8f");

  /** The nil UUID is the "never a real id" SENTINEL (V012 refuses it as a concept/reviewer/actor id) — the one explicit exception. */
  private static final String NIL_UUID = "00000000-0000-0000-0000-000000000000";

  private static Path v012() throws IOException {
    try (Stream<Path> files = Files.list(MigrationInventory.directory())) {
      return files.filter(p -> p.getFileName().toString().startsWith("V012__")).findFirst().orElseThrow();
    }
  }

  private static String executableSql() throws IOException {
    StringBuilder out = new StringBuilder();
    for (String line : Files.readAllLines(v012(), StandardCharsets.UTF_8)) {
      if (!line.stripLeading().startsWith("--")) out.append(line).append('\n');
    }
    return out.toString();
  }

  private static Path moduleRoot() {
    Path here = Path.of("").toAbsolutePath();
    for (Path candidate : List.of(here, here.resolve("platform-curriculum"), here.resolve("services/spring-platform/platform-curriculum"))) {
      if (Files.isDirectory(candidate.resolve("src/main/java/dev/kpssos/platform/curriculum"))) return candidate;
    }
    throw new IllegalStateException("could not locate platform-curriculum from " + here);
  }

  /** The text of the link table's CREATE TABLE statement. */
  private static String linkTableBlock(String sql) {
    int start = sql.indexOf("CREATE TABLE IF NOT EXISTS curriculum_registry.topic_concept_mapping_link");
    assertThat(start).as("the link table is defined").isGreaterThanOrEqualTo(0);
    int end = sql.indexOf("\n);", start);
    return sql.substring(start, end + 3);
  }

  // ---- V012: ownership ----------------------------------------------------------------------------

  @Test
  void v012_is_the_curriculum_mapping_migration() throws IOException {
    assertThat(v012().getFileName().toString()).isEqualTo("V012__curriculum_topic_concept_mapping.sql");
  }

  @Test
  void v012_owns_nothing_outside_the_curriculum_registry_schema() throws IOException {
    String sql = executableSql();

    for (String foreign : List.of("knowledge_engine", "auth.", "public.", "account_lifecycle", "exam_catalog", "preparation.")) {
      assertThat(sql).as("V012 must not reference '%s'", foreign).doesNotContain(foreign);
    }
    Matcher refs = Pattern.compile("(?i)REFERENCES\\s+([\\w.]+)").matcher(sql);
    int found = 0;
    while (refs.find()) {
      found++;
      assertThat(refs.group(1)).as("every foreign key stays inside curriculum_registry").startsWith("curriculum_registry.");
    }
    assertThat(found).as("exactly the seven same-context foreign keys (version, topic, 3x mapping, 2x entry)").isEqualTo(7);
  }

  @Test
  void concept_id_appears_in_exactly_one_table_and_is_never_a_foreign_key() throws IOException {
    String sql = executableSql();
    String link = linkTableBlock(sql);
    int linkStart = sql.indexOf(link);
    int linkEnd = linkStart + link.length();

    Matcher m = Pattern.compile("concept_id").matcher(sql);
    int outside = 0;
    int inside = 0;
    while (m.find()) {
      if (m.start() >= linkStart && m.start() < linkEnd) inside++;
      else outside++;
    }
    assertThat(inside).as("concept_id is declared in the link table").isGreaterThanOrEqualTo(2);
    assertThat(outside).as("concept_id appears nowhere else in V012").isZero();
    // never referenced: the only FK in the link table targets the ENTRY table, on other columns
    assertThat(link).doesNotContainPattern("(?i)concept_id\\s+UUID[^,\\n]*REFERENCES");
    assertThat(link).doesNotContainPattern("(?is)FOREIGN KEY\\s*\\([^)]*concept_id[^)]*\\)");
  }

  // ---- V012: many-to-many -------------------------------------------------------------------------

  @Test
  void the_link_key_is_mapping_topic_and_concept_so_a_topic_can_hold_many_concepts() throws IOException {
    String link = linkTableBlock(executableSql());

    assertThat(link).contains("PRIMARY KEY (mapping_id, curriculum_topic_id, concept_id)");
    assertThat(link).as("no one-concept-per-topic invariant").doesNotContainPattern("(?i)UNIQUE\\s*\\(\\s*mapping_id\\s*,\\s*curriculum_topic_id\\s*\\)");
    assertThat(link).doesNotContainPattern("(?i)PRIMARY KEY\\s*\\(\\s*mapping_id\\s*,\\s*curriculum_topic_id\\s*\\)");
  }

  @Test
  void the_seal_is_unique_per_curriculum_version_and_nothing_is_a_mutable_pointer() throws IOException {
    String sql = executableSql();

    assertThat(sql).containsPattern("(?s)topic_concept_mapping_seal\\s*\\(.*curriculum_version_id\\s+UUID NOT NULL UNIQUE");
    assertThat(sql).doesNotContainIgnoringCase("latest").doesNotContainIgnoringCase("current_mapping").doesNotContainIgnoringCase("is_current").doesNotContainIgnoringCase("is_active");
  }

  // ---- V012: schema only, least privilege ------------------------------------------------------------

  @Test
  void v012_adds_no_business_rows_and_grants_only_select_and_insert() throws IOException {
    String sql = executableSql();

    assertThat(Pattern.compile("(?im)^\\s*(INSERT\\s+INTO|UPDATE\\s+\\w|DELETE\\s+FROM)").matcher(sql).find())
        .as("V012 is schema only — no migration DML")
        .isFalse();

    Matcher grants = Pattern.compile("(?im)^\\s*GRANT\\s+([A-Z, ]+?)\\s+ON\\s+curriculum_registry\\.(topic_concept_mapping\\w*)").matcher(sql);
    int seen = 0;
    while (grants.find()) {
      seen++;
      assertThat(grants.group(1).trim()).as("grant on %s", grants.group(2)).isEqualTo("SELECT, INSERT");
    }
    assertThat(seen).isEqualTo(5);
  }

  @Test
  void v012_touches_no_learning_or_legacy_learner_state_table() throws IOException {
    String sql = executableSql();

    for (String legacy : List.of("study_sessions", "sr_reviews", "sr_items", "wrong_answers", "user_topic_progress", "program_days", "exam_subject_results")) {
      assertThat(Pattern.compile("\\b" + legacy + "\\b").matcher(sql).find()).as("V012 must not mention '%s'", legacy).isFalse();
    }
  }

  // ---- no real Concept id, anywhere ------------------------------------------------------------------

  @Test
  void curriculum_main_sources_contain_no_uuid_literal_and_no_knowledge_engine_token() throws IOException {
    try (Stream<Path> files = Files.walk(moduleRoot().resolve("src/main"))) {
      for (Path file : (Iterable<Path>) files.filter(Files::isRegularFile)::iterator) {
        String text = Files.readString(file, StandardCharsets.UTF_8);
        assertThat(UUID_LITERAL.matcher(text).find()).as("no UUID literal in %s", file.getFileName()).isFalse();
        assertThat(text).as("no knowledge_engine token in %s", file.getFileName()).doesNotContain("knowledge_engine");
      }
    }
    Matcher literals = UUID_LITERAL.matcher(Files.readString(v012(), StandardCharsets.UTF_8));
    while (literals.find()) {
      assertThat(literals.group()).as("the only UUID literal V012 may contain is the nil uuid").isEqualTo(NIL_UUID);
    }
  }

  /** Every UUID literal in a mapping / concept test is obviously synthetic, or an independently computed golden artifact id. */
  @Test
  void every_uuid_literal_in_the_mapping_and_concept_tests_is_synthetic_or_a_golden_artifact_id() throws IOException {
    List<String> offenders = new ArrayList<>();
    int scanned = 0;
    try (Stream<Path> files = Files.walk(moduleRoot().resolve("src/test"))) {
      for (Path file : (Iterable<Path>) files.filter(Files::isRegularFile).filter(p -> p.getFileName().toString().matches("(?i).*(Mapping|Concept).*\\.java"))::iterator) {
        scanned++;
        Matcher m = UUID_LITERAL.matcher(Files.readString(file, StandardCharsets.UTF_8));
        while (m.find()) {
          String uuid = m.group().toLowerCase();
          boolean synthetic = uuid.startsWith(SyntheticConcepts.SYNTHETIC_PREFIX);
          if (!synthetic && !GOLDEN_ARTIFACT_IDS.contains(uuid) && !NIL_UUID.equals(uuid)) offenders.add(file.getFileName() + " :: " + uuid);
        }
      }
    }
    assertThat(scanned).as("the mapping / concept test files were found").isGreaterThan(5);
    assertThat(offenders).as("a UUID literal that is neither obviously synthetic nor a golden id could be a real Concept id").isEmpty();
  }

  @Test
  void the_synthetic_concept_id_space_is_recognisable() {
    assertThat(SyntheticConcepts.concept(1).toString()).isEqualTo("00000000-0000-4000-8000-0000000c0001");
    assertThat(SyntheticConcepts.concept(0xabcd).toString()).startsWith(SyntheticConcepts.SYNTHETIC_PREFIX + "c");
    assertThat(SyntheticConcepts.topic(1).toString()).startsWith(SyntheticConcepts.SYNTHETIC_PREFIX + "b");
    assertThat(SyntheticConcepts.version(1).toString()).startsWith(SyntheticConcepts.SYNTHETIC_PREFIX + "a");
    assertThat(SyntheticConcepts.actor(1).toString()).startsWith(SyntheticConcepts.SYNTHETIC_PREFIX + "d");
  }
}
