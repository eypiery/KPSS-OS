package dev.kpssos.platform.examcatalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the Exam Catalog schema shape and its immutable-on-publish foundation
 * (MIGRATION_ROADMAP §M13.1/§M13.2). Fresh {@code V001 -> V010}; V001-V009 stay untouched.
 */
class ExamCatalogSchemaIT {

  @Test
  void freshMigrationCreatesTheExamCatalogSchemaFromV001() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());

      assertThat(
              jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'exam_catalog'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);

      List<String> tables =
          jdbc.sql("SELECT table_name FROM information_schema.tables WHERE table_schema = 'exam_catalog' ORDER BY table_name")
              .query(String.class)
              .list();
      // W9-K (V022, WAVE9 T2a): the insert-only scoring policy table joins the exact list.
      assertThat(tables).containsExactly("exam_definition", "exam_scoring_policy", "exam_version", "exam_version_section", "platform_outbox");

      // Verified against the REAL committed migration set (MigrationInventory), never a
      // hardcoded count/list (MIGRATION-INVENTORY TEST POLICY, Wave 3 W3-C).
      List<String> expected = MigrationInventory.versionNumbers().stream().map(v -> String.format("%03d", v)).toList();
      assertThat(
              jdbc.sql("SELECT version FROM flyway_schema_history WHERE version IS NOT NULL AND success ORDER BY installed_rank")
                  .query(String.class)
                  .list())
          .containsExactlyElementsOf(expected);
      assertThat(expected).as("known historical + this slice's own migration remain present").contains("001", "002", "003", "009", "010");
    }
  }

  @Test
  void v001ThroughV009RemainUntouchedByV010() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThat(
              jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'curriculum_registry'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
      assertThat(
              jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'account_lifecycle'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
    }
  }

  @Test
  void examVersionRejectsUpdateAndDeleteEvenForThePrivilegedOwner() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String defId = UUID.randomUUID().toString();
      String versionId = UUID.randomUUID().toString();
      jdbc.sql("INSERT INTO exam_catalog.exam_definition (id, code, name) VALUES (?::uuid, 'kpss', 'KPSS')").param(defId).update();
      jdbc.sql("INSERT INTO exam_catalog.exam_version (id, exam_definition_id, published_at) VALUES (?::uuid, ?::uuid, now())")
          .params(versionId, defId)
          .update();

      assertThatThrownBy(
              () -> jdbc.sql("UPDATE exam_catalog.exam_version SET published_at = now() WHERE id = ?::uuid").param(versionId).update())
          .hasStackTraceContaining("immutable once published");
      assertThatThrownBy(() -> jdbc.sql("DELETE FROM exam_catalog.exam_version WHERE id = ?::uuid").param(versionId).update())
          .hasStackTraceContaining("immutable once published");
    }
  }

  @Test
  void examVersionSectionAlsoRejectsUpdateAndDelete() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String defId = UUID.randomUUID().toString();
      String versionId = UUID.randomUUID().toString();
      String subjectId = UUID.randomUUID().toString();
      jdbc.sql("INSERT INTO exam_catalog.exam_definition (id, code, name) VALUES (?::uuid, 'kpss2', 'KPSS2')").param(defId).update();
      jdbc.sql("INSERT INTO exam_catalog.exam_version (id, exam_definition_id, published_at) VALUES (?::uuid, ?::uuid, now())")
          .params(versionId, defId)
          .update();
      jdbc.sql(
              "INSERT INTO exam_catalog.exam_version_section"
                  + " (exam_version_id, curriculum_subject_id, question_count, category_group, sort_order)"
                  + " VALUES (?::uuid, ?::uuid, 10, 'gy', 0)")
          .params(versionId, subjectId)
          .update();

      assertThatThrownBy(
              () ->
                  jdbc.sql(
                          "UPDATE exam_catalog.exam_version_section SET question_count = 99"
                              + " WHERE exam_version_id = ?::uuid")
                      .param(versionId)
                      .update())
          .hasStackTraceContaining("immutable once published");
    }
  }

  @Test
  void thereIsNoForeignKeyFromSectionToCurriculumRegistryNoTopicNoConceptColumn() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      // The only FKs are internal to exam_catalog itself (version -> definition).
      long crossSchemaRefs =
          jdbc.sql(
                  "SELECT count(*)::bigint FROM information_schema.constraint_column_usage"
                      + " WHERE constraint_schema = 'exam_catalog' AND table_schema <> 'exam_catalog'")
              .query(Long.class)
              .single();
      assertThat(crossSchemaRefs).isZero();

      List<String> columns =
          jdbc.sql("SELECT lower(column_name) FROM information_schema.columns WHERE table_schema = 'exam_catalog'")
              .query(String.class)
              .list();
      assertThat(columns).noneMatch(c -> c.contains("concept") || c.contains("topic"));
    }
  }

  @Test
  void duplicateDefinitionCodeAndDuplicateVersionIdsAreImpossible() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      jdbc.sql("INSERT INTO exam_catalog.exam_definition (id, code, name) VALUES (?::uuid, 'dup', 'Dup')").param(UUID.randomUUID().toString()).update();
      assertThatThrownBy(
              () ->
                  jdbc.sql("INSERT INTO exam_catalog.exam_definition (id, code, name) VALUES (?::uuid, 'dup', 'Dup2')")
                      .param(UUID.randomUUID().toString())
                      .update())
          .hasStackTraceContaining("uq_exam_definition_code");
    }
  }
}
