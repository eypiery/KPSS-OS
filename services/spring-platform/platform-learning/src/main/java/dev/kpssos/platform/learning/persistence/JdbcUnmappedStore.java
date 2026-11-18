package dev.kpssos.platform.learning.persistence;

import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.UnmappedStore;
import java.util.List;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/** W7-E — JDBC {@link UnmappedStore} over {@code learning.learning_unmapped} (append-only quarantine, D-W7-12). */
public final class JdbcUnmappedStore implements UnmappedStore {

  private final JdbcClient jdbc;

  public JdbcUnmappedStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
  }

  @Override
  public void append(UnmappedRow row) {
    jdbc.sql(
            "INSERT INTO learning.learning_unmapped (unmapped_id, run_key, user_id, dataset, legacy_ref, outcome, recorded_at)"
                + " VALUES (:id, :run, :user, :dataset, :ref, :outcome, :recorded)")
        .param("id", row.unmappedId())
        .param("run", row.runKey())
        .param("user", row.userId())
        .param("dataset", row.dataset().dbValue())
        .param("ref", row.legacyRef())
        .param("outcome", row.outcome())
        .param("recorded", JdbcSupport.ts(row.recordedAt()))
        .update();
  }

  @Override
  public long count(String runKey) {
    return jdbc.sql("SELECT count(*) FROM learning.learning_unmapped WHERE run_key = :run").param("run", runKey).query(Long.class).single();
  }

  @Override
  public List<UnmappedRow> list(String runKey, UUID userId) {
    return jdbc.sql(
            "SELECT * FROM learning.learning_unmapped WHERE run_key = :run AND user_id = :user ORDER BY dataset, legacy_ref, outcome")
        .param("run", runKey)
        .param("user", userId)
        .query(
            (rs, n) ->
                new UnmappedRow(
                    JdbcSupport.uuid(rs, "unmapped_id"),
                    rs.getString("run_key"),
                    JdbcSupport.uuid(rs, "user_id"),
                    LearningDataset.fromDbValue(rs.getString("dataset")),
                    rs.getString("legacy_ref"),
                    rs.getString("outcome"),
                    JdbcSupport.instant(rs, "recorded_at")))
        .list();
  }
}
