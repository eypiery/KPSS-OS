package dev.kpssos.platform.learning.persistence;

import dev.kpssos.platform.learning.store.GlobalSrStore;
import dev.kpssos.platform.learning.store.LearningOrigin;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W7-E — JDBC {@link GlobalSrStore} over {@code learning.global_sr_state}. {@link #upsert} changes nothing when the
 * schedule (status, step, due date, lapses, model, policy, mapping, curriculum version) is unchanged, so a re-run writes
 * zero rows; a change keeps the row's first {@code origin} / {@code migrated_at}.
 */
public final class JdbcGlobalSrStore implements GlobalSrStore {

  private static final String COLUMNS =
      "user_id, concept_id, schedule_status, current_step, next_review_date, lapse_count, scheduler_model, origin, migrated_at,"
          + " merge_policy_id, mapping_id, curriculum_version_id, source_watermark::text AS source_watermark, updated_at";

  private final JdbcClient jdbc;

  public JdbcGlobalSrStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
  }

  @Override
  public void upsert(GlobalSrRow row) {
    jdbc.sql(
            "INSERT INTO learning.global_sr_state AS t (user_id, concept_id, schedule_status, current_step, next_review_date,"
                + " lapse_count, scheduler_model, origin, migrated_at, merge_policy_id, mapping_id, curriculum_version_id,"
                + " source_watermark, updated_at) VALUES (:user, :concept, :status, CAST(:step AS smallint), CAST(:due AS date),"
                + " :lapse, :model, :origin, CAST(:migrated AS timestamptz), :policy, :mapping, :version, CAST(:watermark AS jsonb),"
                + " :updated)"
                + " ON CONFLICT (user_id, concept_id) DO UPDATE SET schedule_status = EXCLUDED.schedule_status,"
                + " current_step = EXCLUDED.current_step, next_review_date = EXCLUDED.next_review_date,"
                + " lapse_count = EXCLUDED.lapse_count, scheduler_model = EXCLUDED.scheduler_model,"
                + " merge_policy_id = EXCLUDED.merge_policy_id, mapping_id = EXCLUDED.mapping_id,"
                + " curriculum_version_id = EXCLUDED.curriculum_version_id, source_watermark = EXCLUDED.source_watermark,"
                + " updated_at = EXCLUDED.updated_at"
                + " WHERE (t.schedule_status, t.current_step, t.next_review_date, t.lapse_count, t.scheduler_model,"
                + " t.merge_policy_id, t.mapping_id, t.curriculum_version_id) IS DISTINCT FROM (EXCLUDED.schedule_status,"
                + " EXCLUDED.current_step, EXCLUDED.next_review_date, EXCLUDED.lapse_count, EXCLUDED.scheduler_model,"
                + " EXCLUDED.merge_policy_id, EXCLUDED.mapping_id, EXCLUDED.curriculum_version_id)")
        .param("user", row.userId())
        .param("concept", row.conceptId())
        .param("status", row.status().name())
        .param("step", row.currentStep() == null ? null : row.currentStep().shortValue())
        .param("due", row.nextReviewDate())
        .param("lapse", row.lapseCount())
        .param("model", row.schedulerModel())
        .param("origin", row.origin().name())
        .param("migrated", JdbcSupport.ts(row.migratedAt()))
        .param("policy", row.mergePolicyId())
        .param("mapping", row.mappingId())
        .param("version", row.curriculumVersionId())
        .param("watermark", row.sourceWatermarkJson())
        .param("updated", JdbcSupport.ts(row.updatedAt()))
        .update();
  }

  @Override
  public Optional<GlobalSrRow> find(UUID userId, UUID conceptId) {
    return jdbc.sql("SELECT " + COLUMNS + " FROM learning.global_sr_state WHERE user_id = :user AND concept_id = :concept")
        .param("user", userId)
        .param("concept", conceptId)
        .query((rs, n) -> map(rs))
        .optional();
  }

  /** Every SR state of a learner, by concept id text. */
  public List<GlobalSrRow> forUser(UUID userId) {
    return jdbc.sql("SELECT " + COLUMNS + " FROM learning.global_sr_state WHERE user_id = :user ORDER BY concept_id::text")
        .param("user", userId)
        .query((rs, n) -> map(rs))
        .list();
  }

  @Override
  public boolean delete(UUID userId, UUID conceptId) {
    return jdbc.sql("DELETE FROM learning.global_sr_state WHERE user_id = :user AND concept_id = :concept")
            .param("user", userId)
            .param("concept", conceptId)
            .update()
        > 0;
  }

  static GlobalSrRow map(ResultSet rs) throws SQLException {
    return new GlobalSrRow(
        JdbcSupport.uuid(rs, "user_id"),
        JdbcSupport.uuid(rs, "concept_id"),
        ScheduleStatus.valueOf(rs.getString("schedule_status")),
        JdbcSupport.nullableInt(rs, "current_step"),
        rs.getObject("next_review_date", LocalDate.class),
        rs.getInt("lapse_count"),
        rs.getString("scheduler_model"),
        LearningOrigin.valueOf(rs.getString("origin")),
        JdbcSupport.instant(rs, "migrated_at"),
        rs.getString("merge_policy_id"),
        JdbcSupport.uuid(rs, "mapping_id"),
        JdbcSupport.uuid(rs, "curriculum_version_id"),
        rs.getString("source_watermark"),
        JdbcSupport.instant(rs, "updated_at"));
  }
}
