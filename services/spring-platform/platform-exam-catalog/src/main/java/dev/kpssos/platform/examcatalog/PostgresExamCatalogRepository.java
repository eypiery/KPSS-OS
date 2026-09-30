package dev.kpssos.platform.examcatalog;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link ExamCatalogRepository}, bound to the Exam Catalog context's OWN
 * {@code ContextBoundDataSource} ({@code search_path} pinned to {@code exam_catalog},
 * non-privileged role). It never reaches the foundation {@code RuntimeDatabase} or a sibling
 * schema (Curriculum Registry included — {@code curriculum_subject_id} is stored as a plain
 * column, never joined against).
 *
 * <p>{@link #publish} writes the definition (if new) + version + section rows AND the {@link
 * OutboxStore} row in ONE local transaction (§M9.3). Explicit SQL only ({@link JdbcClient}); no
 * JPA / Hibernate; no update path on the version/section tables — immutable-on-publish, matching
 * their schema triggers (defence in depth).
 */
public class PostgresExamCatalogRepository implements ExamCatalogRepository {

  private final JdbcClient jdbc;
  private final OutboxStore outboxStore;
  private final TransactionTemplate tx;

  public PostgresExamCatalogRepository(DataSource dataSource, OutboxStore outboxStore) {
    this.jdbc = JdbcClient.create(dataSource);
    this.outboxStore = outboxStore;
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
  }

  @Override
  public Optional<ExamDefinition> findDefinitionById(UUID id) {
    return jdbc.sql("SELECT id, code, name FROM exam_catalog.exam_definition WHERE id = ?::uuid")
        .param(id.toString())
        .query((rs, n) -> new ExamDefinition(UUID.fromString(rs.getString("id")), rs.getString("code"), rs.getString("name")))
        .optional();
  }

  @Override
  public Optional<ExamVersion> findVersionById(UUID id) {
    Optional<VersionRow> versionRow =
        jdbc.sql("SELECT id, exam_definition_id, published_at FROM exam_catalog.exam_version WHERE id = ?::uuid")
            .param(id.toString())
            .query(PostgresExamCatalogRepository::mapVersionRow)
            .optional();
    if (versionRow.isEmpty()) {
      return Optional.empty();
    }

    List<ExamVersionSection> sections =
        jdbc.sql(
                "SELECT curriculum_subject_id, question_count, category_group, sort_order"
                    + " FROM exam_catalog.exam_version_section WHERE exam_version_id = ?::uuid"
                    + " ORDER BY sort_order")
            .param(id.toString())
            .query(
                (rs, n) ->
                    new ExamVersionSection(
                        UUID.fromString(rs.getString("curriculum_subject_id")),
                        rs.getInt("question_count"),
                        rs.getString("category_group"),
                        rs.getInt("sort_order")))
            .list();

    return Optional.of(new ExamVersion(id, versionRow.get().examDefinitionId(), versionRow.get().publishedAt(), sections));
  }

  @Override
  public void publish(ExamDefinition definition, ExamVersion version, OutboxEnvelope publishedEvent) {
    tx.executeWithoutResult(
        status -> {
          jdbc.sql(
                  "INSERT INTO exam_catalog.exam_definition (id, code, name) VALUES (?::uuid, ?, ?)"
                      + " ON CONFLICT (id) DO NOTHING")
              .params(definition.id().toString(), definition.code(), definition.name())
              .update();

          jdbc.sql("INSERT INTO exam_catalog.exam_version (id, exam_definition_id, published_at) VALUES (?::uuid, ?::uuid, ?)")
              .params(
                  version.id().toString(),
                  version.examDefinitionId().toString(),
                  OffsetDateTime.ofInstant(version.publishedAt(), java.time.ZoneOffset.UTC))
              .update();

          for (ExamVersionSection section : version.sections()) {
            jdbc.sql(
                    "INSERT INTO exam_catalog.exam_version_section"
                        + " (exam_version_id, curriculum_subject_id, question_count, category_group, sort_order)"
                        + " VALUES (?::uuid, ?::uuid, ?, ?, ?)")
                .params(
                    version.id().toString(),
                    section.curriculumSubjectId().toString(),
                    section.questionCount(),
                    section.categoryGroup(),
                    section.order())
                .update();
          }

          outboxStore.append(publishedEvent);
        });
  }

  private static VersionRow mapVersionRow(ResultSet rs, int rowNum) throws SQLException {
    return new VersionRow(
        UUID.fromString(rs.getString("id")),
        UUID.fromString(rs.getString("exam_definition_id")),
        rs.getObject("published_at", OffsetDateTime.class).toInstant());
  }

  private record VersionRow(UUID id, UUID examDefinitionId, java.time.Instant publishedAt) {}
}
