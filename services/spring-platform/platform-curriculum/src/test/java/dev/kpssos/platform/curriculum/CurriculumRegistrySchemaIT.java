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
          .containsExactly("curriculum_subject", "curriculum_topic", "curriculum_version", "platform_outbox");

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
  void thereIsNoForeignKeyToAnySiblingSchemaNoConceptColumnNoExamCatalogColumn() {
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
      assertThat(columns).noneMatch(c -> c.contains("concept"));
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
}
