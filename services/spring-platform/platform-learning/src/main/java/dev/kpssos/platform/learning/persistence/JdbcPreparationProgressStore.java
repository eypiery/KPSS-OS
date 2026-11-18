package dev.kpssos.platform.learning.persistence;

import dev.kpssos.platform.learning.store.LearningOrigin;
import dev.kpssos.platform.learning.store.PreparationProgressStore;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W7-E — JDBC {@link PreparationProgressStore}. Both upserts change nothing when the row's value columns are unchanged
 * (a re-run writes zero rows) and keep the row's first {@code origin} / {@code migrated_at}.
 */
public final class JdbcPreparationProgressStore implements PreparationProgressStore {

  private final JdbcClient jdbc;

  public JdbcPreparationProgressStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
  }

  @Override
  public void upsertTopic(TopicProgressRow row) {
    jdbc.sql(
            "INSERT INTO learning.preparation_progress AS t (preparation_id, curriculum_topic_id, user_id, legacy_topic_key,"
                + " is_completed, completed_at, origin, migrated_at, provenance, updated_at) VALUES (:prep, :topic, :user, :key,"
                + " :completed, CAST(:completedAt AS timestamptz), :origin, CAST(:migrated AS timestamptz), :provenance, :updated)"
                + " ON CONFLICT (preparation_id, curriculum_topic_id) DO UPDATE SET user_id = EXCLUDED.user_id,"
                + " legacy_topic_key = EXCLUDED.legacy_topic_key, is_completed = EXCLUDED.is_completed,"
                + " completed_at = EXCLUDED.completed_at, provenance = EXCLUDED.provenance, updated_at = EXCLUDED.updated_at"
                + " WHERE (t.user_id, t.legacy_topic_key, t.is_completed, t.completed_at, t.provenance)"
                + " IS DISTINCT FROM (EXCLUDED.user_id, EXCLUDED.legacy_topic_key, EXCLUDED.is_completed, EXCLUDED.completed_at,"
                + " EXCLUDED.provenance)")
        .param("prep", row.preparationId())
        .param("topic", row.curriculumTopicId())
        .param("user", row.userId())
        .param("key", row.legacyTopicKey())
        .param("completed", row.isCompleted())
        .param("completedAt", JdbcSupport.ts(row.completedAt()))
        .param("origin", row.origin().name())
        .param("migrated", JdbcSupport.ts(row.migratedAt()))
        .param("provenance", row.provenance().dbValue())
        .param("updated", JdbcSupport.ts(row.updatedAt()))
        .update();
  }

  @Override
  public boolean deleteTopic(UUID preparationId, UUID curriculumTopicId) {
    return jdbc.sql("DELETE FROM learning.preparation_progress WHERE preparation_id = :prep AND curriculum_topic_id = :topic")
            .param("prep", preparationId)
            .param("topic", curriculumTopicId)
            .update()
        > 0;
  }

  @Override
  public List<TopicProgressRow> topics(UUID preparationId) {
    return jdbc.sql("SELECT * FROM learning.preparation_progress WHERE preparation_id = :prep ORDER BY curriculum_topic_id::text")
        .param("prep", preparationId)
        .query((rs, n) -> mapTopic(rs))
        .list();
  }

  @Override
  public void upsertConcept(ConceptProgressRow row) {
    jdbc.sql(
            "INSERT INTO learning.preparation_concept_progress AS t (preparation_id, concept_id, user_id, is_completed,"
                + " contributing_topic_ids, rule_id, mapping_id, origin, migrated_at, updated_at) VALUES (:prep, :concept, :user,"
                + " :completed, CAST(:topics AS uuid[]), :rule, :mapping, :origin, CAST(:migrated AS timestamptz), :updated)"
                + " ON CONFLICT (preparation_id, concept_id) DO UPDATE SET user_id = EXCLUDED.user_id,"
                + " is_completed = EXCLUDED.is_completed, contributing_topic_ids = EXCLUDED.contributing_topic_ids,"
                + " rule_id = EXCLUDED.rule_id, mapping_id = EXCLUDED.mapping_id, updated_at = EXCLUDED.updated_at"
                + " WHERE (t.user_id, t.is_completed, t.contributing_topic_ids, t.rule_id, t.mapping_id)"
                + " IS DISTINCT FROM (EXCLUDED.user_id, EXCLUDED.is_completed, EXCLUDED.contributing_topic_ids, EXCLUDED.rule_id,"
                + " EXCLUDED.mapping_id)")
        .param("prep", row.preparationId())
        .param("concept", row.conceptId())
        .param("user", row.userId())
        .param("completed", row.isCompleted())
        .param("topics", JdbcSupport.uuidArray(row.contributingTopicIds()))
        .param("rule", row.ruleId())
        .param("mapping", row.mappingId())
        .param("origin", row.origin().name())
        .param("migrated", JdbcSupport.ts(row.migratedAt()))
        .param("updated", JdbcSupport.ts(row.updatedAt()))
        .update();
  }

  @Override
  public boolean deleteConcept(UUID preparationId, UUID conceptId) {
    return jdbc.sql("DELETE FROM learning.preparation_concept_progress WHERE preparation_id = :prep AND concept_id = :concept")
            .param("prep", preparationId)
            .param("concept", conceptId)
            .update()
        > 0;
  }

  @Override
  public List<ConceptProgressRow> concepts(UUID preparationId) {
    return jdbc.sql("SELECT * FROM learning.preparation_concept_progress WHERE preparation_id = :prep ORDER BY concept_id::text")
        .param("prep", preparationId)
        .query((rs, n) -> mapConcept(rs))
        .list();
  }

  static TopicProgressRow mapTopic(ResultSet rs) throws SQLException {
    return new TopicProgressRow(
        JdbcSupport.uuid(rs, "preparation_id"),
        JdbcSupport.uuid(rs, "curriculum_topic_id"),
        JdbcSupport.uuid(rs, "user_id"),
        rs.getString("legacy_topic_key"),
        rs.getBoolean("is_completed"),
        JdbcSupport.instant(rs, "completed_at"),
        LearningOrigin.valueOf(rs.getString("origin")),
        JdbcSupport.instant(rs, "migrated_at"),
        "observed".equals(rs.getString("provenance")) ? Provenance.OBSERVED : Provenance.IMPORTED_AGGREGATE,
        JdbcSupport.instant(rs, "updated_at"));
  }

  static ConceptProgressRow mapConcept(ResultSet rs) throws SQLException {
    return new ConceptProgressRow(
        JdbcSupport.uuid(rs, "preparation_id"),
        JdbcSupport.uuid(rs, "concept_id"),
        JdbcSupport.uuid(rs, "user_id"),
        rs.getBoolean("is_completed"),
        JdbcSupport.uuidList(rs, "contributing_topic_ids"),
        rs.getString("rule_id"),
        JdbcSupport.uuid(rs, "mapping_id"),
        LearningOrigin.valueOf(rs.getString("origin")),
        JdbcSupport.instant(rs, "migrated_at"),
        JdbcSupport.instant(rs, "updated_at"));
  }
}
