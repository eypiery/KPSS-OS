package dev.kpssos.platform.curriculum;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link CurriculumRegistryRepository}, bound to the Curriculum Registry
 * context's OWN {@code ContextBoundDataSource} ({@code search_path} pinned to {@code
 * curriculum_registry}, non-privileged role). It never reaches the foundation {@code
 * RuntimeDatabase} or a sibling schema.
 *
 * <p>Every object reference is schema-qualified to {@code curriculum_registry.*}, so a read can
 * never resolve against a decoy in another schema even if {@code search_path} were altered
 * (same defence-in-depth discipline as {@code PostgresAccountStandingRepository}).
 *
 * <p>{@link #publish} writes the full subject/topic tree AND the {@link OutboxStore} row in ONE
 * local transaction (§M9.3 — state mutation + outbox record atomically). Explicit SQL only
 * ({@link JdbcClient}); no JPA / Hibernate; no update path — the three curriculum tables are
 * INSERT-only from this adapter, matching their append-only / immutable-on-publish schema
 * triggers (defence in depth).
 */
public class PostgresCurriculumRegistryRepository implements CurriculumRegistryRepository {

  private final JdbcClient jdbc;
  private final OutboxStore outboxStore;
  private final TransactionTemplate tx;

  public PostgresCurriculumRegistryRepository(DataSource dataSource, OutboxStore outboxStore) {
    this.jdbc = JdbcClient.create(dataSource);
    this.outboxStore = outboxStore;
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
  }

  @Override
  public Optional<CurriculumVersion> findById(UUID id) {
    Optional<OffsetDateTime> publishedAt =
        jdbc.sql("SELECT published_at FROM curriculum_registry.curriculum_version WHERE id = ?::uuid")
            .param(id.toString())
            .query((rs, n) -> rs.getObject("published_at", OffsetDateTime.class))
            .optional();
    if (publishedAt.isEmpty()) {
      return Optional.empty();
    }

    List<TopicRow> topicRows =
        jdbc.sql(
                "SELECT t.id, t.curriculum_subject_id, t.legacy_subject_id, t.legacy_topic_id, t.name, t.sort_order"
                    + " FROM curriculum_registry.curriculum_topic t"
                    + " JOIN curriculum_registry.curriculum_subject s ON s.id = t.curriculum_subject_id"
                    + " WHERE s.curriculum_version_id = ?::uuid"
                    + " ORDER BY t.sort_order")
            .param(id.toString())
            .query(PostgresCurriculumRegistryRepository::mapTopicRow)
            .list();
    Map<UUID, List<CurriculumTopic>> topicsBySubject = new LinkedHashMap<>();
    for (TopicRow row : topicRows) {
      topicsBySubject
          .computeIfAbsent(row.subjectId(), ignored -> new ArrayList<>())
          .add(new CurriculumTopic(row.id(), row.subjectId(), row.legacySubjectId(), row.legacyTopicId(), row.name(), row.order()));
    }

    List<CurriculumSubject> subjects =
        jdbc.sql(
                "SELECT id, curriculum_version_id, legacy_subject_id, name, sort_order"
                    + " FROM curriculum_registry.curriculum_subject"
                    + " WHERE curriculum_version_id = ?::uuid"
                    + " ORDER BY sort_order")
            .param(id.toString())
            .query(
                (rs, n) -> {
                  UUID subjectId = UUID.fromString(rs.getString("id"));
                  return new CurriculumSubject(
                      subjectId,
                      UUID.fromString(rs.getString("curriculum_version_id")),
                      nullableUuid(rs, "legacy_subject_id"),
                      rs.getString("name"),
                      rs.getInt("sort_order"),
                      topicsBySubject.getOrDefault(subjectId, List.of()));
                })
            .list();

    return Optional.of(new CurriculumVersion(id, publishedAt.get().toInstant(), subjects));
  }

  @Override
  public void publish(CurriculumVersion version, OutboxEnvelope publishedEvent) {
    tx.executeWithoutResult(
        status -> {
          jdbc.sql("INSERT INTO curriculum_registry.curriculum_version (id, published_at) VALUES (?::uuid, ?)")
              .params(version.id().toString(), OffsetDateTime.ofInstant(version.publishedAt(), java.time.ZoneOffset.UTC))
              .update();

          for (CurriculumSubject subject : version.subjects()) {
            jdbc.sql(
                    "INSERT INTO curriculum_registry.curriculum_subject"
                        + " (id, curriculum_version_id, legacy_subject_id, name, sort_order)"
                        + " VALUES (?::uuid, ?::uuid, ?::uuid, ?, ?)")
                .params(
                    subject.id().toString(),
                    subject.curriculumVersionId().toString(),
                    subject.legacySubjectId() == null ? null : subject.legacySubjectId().toString(),
                    subject.name(),
                    subject.order())
                .update();

            for (CurriculumTopic topic : subject.topics()) {
              jdbc.sql(
                      "INSERT INTO curriculum_registry.curriculum_topic"
                          + " (id, curriculum_subject_id, legacy_subject_id, legacy_topic_id, name, sort_order)"
                          + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, ?, ?)")
                  .params(
                      topic.id().toString(),
                      topic.curriculumSubjectId().toString(),
                      topic.legacySubjectId() == null ? null : topic.legacySubjectId().toString(),
                      topic.legacyTopicId() == null ? null : topic.legacyTopicId().toString(),
                      topic.name(),
                      topic.order())
                  .update();
            }
          }

          outboxStore.append(publishedEvent);
        });
  }

  private static TopicRow mapTopicRow(ResultSet rs, int rowNum) throws SQLException {
    return new TopicRow(
        UUID.fromString(rs.getString("id")),
        UUID.fromString(rs.getString("curriculum_subject_id")),
        nullableUuid(rs, "legacy_subject_id"),
        nullableUuid(rs, "legacy_topic_id"),
        rs.getString("name"),
        rs.getInt("sort_order"));
  }

  private static UUID nullableUuid(ResultSet rs, String column) throws SQLException {
    String value = rs.getString(column);
    return value == null ? null : UUID.fromString(value);
  }

  private record TopicRow(
      UUID id, UUID subjectId, UUID legacySubjectId, UUID legacyTopicId, String name, int order) {}
}
