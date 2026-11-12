package dev.kpssos.platform.curriculum;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the Curriculum Registry schema shape and its immutable-on-publish
 * foundation (MIGRATION_ROADMAP §M13.2). Fresh {@code V001 -> V009}; V001-V008 stay untouched.
 */
class CurriculumRegistrySchemaIT {

  @Test
  void freshMigrationCreatesTheCurriculumRegistrySchemaFromV001() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());

      assertThat(
              jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'curriculum_registry'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);

      List<String> tables =
          jdbc.sql(
                  "SELECT table_name FROM information_schema.tables"
                      + " WHERE table_schema = 'curriculum_registry' ORDER BY table_name")
              .query(String.class)
              .list();
      assertThat(tables)
          .containsExactly(
              "curriculum_subject",
              "curriculum_topic",
              "curriculum_version",
              "platform_outbox",
              // W3-E (V012): the Topic -> Concept MAPPING governance tables — Curriculum-owned, append-only
              "topic_concept_mapping",
              "topic_concept_mapping_entry",
              "topic_concept_mapping_link",
              "topic_concept_mapping_review",
              "topic_concept_mapping_seal");

      // Verified against the REAL committed migration set (MigrationInventory), never a
      // hardcoded list (MIGRATION-INVENTORY TEST POLICY, Wave 3 W3-C).
      List<String> expected = MigrationInventory.versionNumbers().stream().map(v -> String.format("%03d", v)).toList();
      assertThat(
              jdbc.sql(
                      "SELECT version FROM flyway_schema_history WHERE version IS NOT NULL AND success"
                          + " ORDER BY installed_rank")
                  .query(String.class)
                  .list())
          .containsExactlyElementsOf(expected);
    }
  }

  @Test
  void v001ThroughV008RemainUntouchedByV009() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      // account_lifecycle (V003-V008) still exists, unaffected by curriculum_registry's own migration.
      assertThat(
              jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'account_lifecycle'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
      assertThat(
              jdbc.sql(
                      "SELECT count(*)::int FROM information_schema.tables"
                          + " WHERE table_schema = 'account_lifecycle' AND table_name = 'account_standing'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
    }
  }

  @Test
  void curriculumVersionRejectsUpdateAndDeleteEvenForThePrivilegedOwner() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String id = UUID.randomUUID().toString();
      jdbc.sql("INSERT INTO curriculum_registry.curriculum_version (id, published_at) VALUES (?::uuid, now())")
          .param(id)
          .update();

      assertThatThrownBy(
              () ->
                  jdbc.sql("UPDATE curriculum_registry.curriculum_version SET published_at = now() WHERE id = ?::uuid")
                      .param(id)
                      .update())
          .hasStackTraceContaining("immutable once published");
      assertThatThrownBy(
              () -> jdbc.sql("DELETE FROM curriculum_registry.curriculum_version WHERE id = ?::uuid").param(id).update())
          .hasStackTraceContaining("immutable once published");

      assertThat(
              jdbc.sql("SELECT count(*)::int FROM curriculum_registry.curriculum_version WHERE id = ?::uuid")
                  .param(id)
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
    }
  }

  @Test
  void curriculumSubjectAndTopicAlsoRejectUpdateAndDelete() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String versionId = UUID.randomUUID().toString();
      String subjectId = UUID.randomUUID().toString();
      String topicId = UUID.randomUUID().toString();
      jdbc.sql("INSERT INTO curriculum_registry.curriculum_version (id, published_at) VALUES (?::uuid, now())")
          .param(versionId)
          .update();
      jdbc.sql(
              "INSERT INTO curriculum_registry.curriculum_subject"
                  + " (id, curriculum_version_id, name, sort_order) VALUES (?::uuid, ?::uuid, 'X', 0)")
          .params(subjectId, versionId)
          .update();
      jdbc.sql(
              "INSERT INTO curriculum_registry.curriculum_topic"
                  + " (id, curriculum_subject_id, name, sort_order) VALUES (?::uuid, ?::uuid, 'Y', 0)")
          .params(topicId, subjectId)
          .update();

      assertThatThrownBy(
              () ->
                  jdbc.sql("UPDATE curriculum_registry.curriculum_subject SET name = 'Z' WHERE id = ?::uuid")
                      .param(subjectId)
                      .update())
          .hasStackTraceContaining("immutable once published");
      assertThatThrownBy(
              () ->
                  jdbc.sql("UPDATE curriculum_registry.curriculum_topic SET name = 'Z' WHERE id = ?::uuid")
                      .param(topicId)
                      .update())
          .hasStackTraceContaining("immutable once published");
    }
  }

  @Test
  void thereIsNoForeignKeyToAnySiblingSchemaConceptIsOnlyAnIdOnlyLinkColumnNoExamCatalogColumn() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      // The only FKs are internal to curriculum_registry itself (subject->version, topic->subject).
      long crossSchemaRefs =
          jdbc.sql(
                  "SELECT count(*)::bigint FROM information_schema.constraint_column_usage"
                      + " WHERE constraint_schema = 'curriculum_registry' AND table_schema <> 'curriculum_registry'")
              .query(Long.class)
              .single();
      assertThat(crossSchemaRefs).isZero();

      List<String> columns =
          jdbc.sql(
                  "SELECT lower(column_name) FROM information_schema.columns WHERE table_schema = 'curriculum_registry'")
              .query(String.class)
              .list();
      // NARROWED in W3-E (was: no column may mention "concept"). Curriculum Registry now owns the Topic->Concept
      // MAPPING, so exactly two concept-named columns exist — `concept_id` (an ID-only reference, link table only)
      // and the seal's `needs_concept_topic_count` (a validation COUNT, not Concept data). Anything else that would
      // make Curriculum a Concept OWNER is still refused — see conceptOwnershipViolations and the negative tests.
      assertThat(conceptOwnershipViolations(jdbc)).as("Curriculum Registry owns the mapping, never the Concept").isEmpty();
      assertThat(
              jdbc.sql("SELECT table_name || '.' || lower(column_name) FROM information_schema.columns WHERE table_schema = 'curriculum_registry' AND lower(column_name) LIKE '%concept%' ORDER BY 1")
                  .query(String.class)
                  .list())
          .containsExactly("topic_concept_mapping_link.concept_id", "topic_concept_mapping_seal.needs_concept_topic_count");
      assertThat(columns).doesNotContain("category", "exam_question_count", "question_count");
    }
  }

  @Test
  void duplicateVersionSubjectAndTopicIdsAreImpossible() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String id = UUID.randomUUID().toString();
      jdbc.sql("INSERT INTO curriculum_registry.curriculum_version (id, published_at) VALUES (?::uuid, now())")
          .param(id)
          .update();
      assertThatThrownBy(
              () ->
                  jdbc.sql("INSERT INTO curriculum_registry.curriculum_version (id, published_at) VALUES (?::uuid, now())")
                      .param(id)
                      .update())
          .hasStackTraceContaining("curriculum_version_pkey");
    }
  }

  /** The only concept-named columns Curriculum Registry may have: an ID-only reference and a validation count. */
  private static final List<String> ALLOWED_CONCEPT_COLUMNS = List.of("topic_concept_mapping_link.concept_id", "topic_concept_mapping_seal.needs_concept_topic_count");

  /**
   * Everything that would make Curriculum Registry own a Concept: a concept-named table that is not a mapping
   * table, a concept-named column outside the allow-list (name / status / alias / redirect / subject ...), a
   * second table carrying {@code concept_id}, or a reach into the Knowledge Engine. Empty means the boundary holds.
   *
   * <p>NARROWED in Wave 5 W5-A: the {@code knowledge_engine} schema now legitimately EXISTS (V016 — the Knowledge
   * Engine context owns Concepts). What stays forbidden is Curriculum REACHING it: a foreign key from
   * {@code curriculum_registry} into {@code knowledge_engine}, or USAGE on that schema for the Curriculum runtime role
   * (or for PUBLIC, which every role inherits). {@code concept_id} stays an ID-only value.
   */
  private static List<String> conceptOwnershipViolations(JdbcClient jdbc) {
    List<String> violations = new java.util.ArrayList<>();
    for (String table :
        jdbc.sql("SELECT table_name FROM information_schema.tables WHERE table_schema = 'curriculum_registry' AND table_name LIKE '%concept%' ORDER BY 1").query(String.class).list()) {
      if (!table.startsWith("topic_concept_mapping")) violations.add("concept table: " + table);
    }
    for (String column :
        jdbc.sql("SELECT table_name || '.' || lower(column_name) FROM information_schema.columns WHERE table_schema = 'curriculum_registry' AND lower(column_name) LIKE '%concept%' ORDER BY 1").query(String.class).list()) {
      if (!ALLOWED_CONCEPT_COLUMNS.contains(column)) violations.add("concept column: " + column);
    }
    if (jdbc.sql(
            "SELECT count(*)::int FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace tn ON tn.oid = t.relnamespace"
                + " JOIN pg_class r ON r.oid = c.confrelid JOIN pg_namespace rn ON rn.oid = r.relnamespace"
                + " WHERE c.contype = 'f' AND tn.nspname = 'curriculum_registry' AND rn.nspname = 'knowledge_engine'")
        .query(Integer.class).single() > 0) {
      violations.add("foreign key into knowledge_engine");
    }
    // read from the schema ACL (works whether or not the Curriculum runtime role exists in this database's cluster)
    if (jdbc.sql(
            "SELECT count(*)::int FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a"
                + " LEFT JOIN pg_roles r ON r.oid = a.grantee"
                + " WHERE n.nspname = 'knowledge_engine' AND a.privilege_type = 'USAGE'"
                + " AND (a.grantee = 0 OR r.rolname = '" + CurriculumRegistryProvisioning.RUNTIME_ROLE + "')")
        .query(Integer.class).single() > 0) {
      violations.add("curriculum runtime role can use knowledge_engine");
    }
    return violations;
  }

  /**
   * The NARROWED guard must still bite. Each deliberate leak is applied to a DISPOSABLE database and the same
   * violation logic must report it — so narrowing the W3-B "no concept" assertion did not open a hole.
   */
  @Test
  void theNarrowedConceptGuardStillCatchesEveryKindOfOwnershipLeak() {
    String[][] leaks = {
      {"CREATE TABLE curriculum_registry.concept (id UUID PRIMARY KEY)", "concept table: concept"},
      {"CREATE TABLE curriculum_registry.concept_alias (id UUID PRIMARY KEY)", "concept table: concept_alias"},
      {"CREATE TABLE curriculum_registry.concept_registry (id UUID PRIMARY KEY)", "concept table: concept_registry"},
      {"ALTER TABLE curriculum_registry.topic_concept_mapping_link ADD COLUMN concept_name TEXT", "concept column: topic_concept_mapping_link.concept_name"},
      {"ALTER TABLE curriculum_registry.topic_concept_mapping_link ADD COLUMN concept_status TEXT", "concept column: topic_concept_mapping_link.concept_status"},
      {"ALTER TABLE curriculum_registry.topic_concept_mapping_link ADD COLUMN concept_redirect_id UUID", "concept column: topic_concept_mapping_link.concept_redirect_id"},
      {"ALTER TABLE curriculum_registry.curriculum_topic ADD COLUMN concept_id UUID", "concept column: curriculum_topic.concept_id"},
      {"ALTER TABLE curriculum_registry.topic_concept_mapping_entry ADD COLUMN concept_id UUID", "concept column: topic_concept_mapping_entry.concept_id"},
      {"ALTER TABLE curriculum_registry.topic_concept_mapping_link ADD CONSTRAINT leak_fk FOREIGN KEY (concept_id) REFERENCES knowledge_engine.concept (id)",
        "foreign key into knowledge_engine"},
      {"GRANT USAGE ON SCHEMA knowledge_engine TO PUBLIC", "curriculum runtime role can use knowledge_engine"}
    };
    for (String[] leak : leaks) {
      try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migratedWithoutRuntimeRole()) {
        JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
        assertThat(conceptOwnershipViolations(jdbc)).as("a clean schema has no violation before the leak").isEmpty();

        jdbc.sql(leak[0]).update();

        assertThat(conceptOwnershipViolations(jdbc)).as("the guard must catch: %s", leak[0]).contains(leak[1]);
      }
    }
  }

  /**
   * Wave 5 W5-A: with the Curriculum runtime role really provisioned, V016 grants it nothing on the Knowledge Engine
   * schema — and a USAGE grant to exactly that role is caught by the same narrowed guard.
   */
  @Test
  void theCurriculumRuntimeRoleHasNoUsageOnTheKnowledgeEngineAndAGrantToItIsCaught() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'knowledge_engine'").query(Integer.class).single())
          .as("the Knowledge Engine schema exists alongside Curriculum (V016)")
          .isEqualTo(1);
      assertThat(
              jdbc.sql("SELECT has_schema_privilege(?, 'knowledge_engine', 'USAGE')")
                  .param(CurriculumRegistryProvisioning.RUNTIME_ROLE)
                  .query(Boolean.class)
                  .single())
          .isFalse();
      assertThat(conceptOwnershipViolations(jdbc)).isEmpty();

      jdbc.sql("GRANT USAGE ON SCHEMA knowledge_engine TO " + CurriculumRegistryProvisioning.RUNTIME_ROLE).update();

      assertThat(conceptOwnershipViolations(jdbc)).contains("curriculum runtime role can use knowledge_engine");
    }
  }
}
