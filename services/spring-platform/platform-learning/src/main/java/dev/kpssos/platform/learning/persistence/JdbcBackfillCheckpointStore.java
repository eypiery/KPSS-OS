package dev.kpssos.platform.learning.persistence;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.learning.port.StreamWatermark;
import dev.kpssos.platform.learning.store.BackfillCheckpointStore;
import java.io.IOException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W7-E — JDBC {@link BackfillCheckpointStore}. A learner's checkpoint is opened {@code in_progress}, then either
 * completed or rejected; {@link #beginLearner} never reopens a completed or rejected checkpoint (it returns it
 * unchanged, and the backfill skips that learner), so a resumed run neither duplicates nor un-does a finished learner.
 */
public final class JdbcBackfillCheckpointStore implements BackfillCheckpointStore {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String CHECKPOINT_COLUMNS =
      "run_key, user_id, status, rejection_reason, watermark::text AS watermark, started_at, updated_at, completed_at";

  private final JdbcClient jdbc;

  public JdbcBackfillCheckpointStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
  }

  @Override
  public RunRow startOrResumeRun(String runKey, Instant now) {
    jdbc.sql(
            "INSERT INTO learning.learning_backfill_run (run_key, status, imported_count, rejected_count, started_at, updated_at,"
                + " completed_at) VALUES (:run, 'in_progress', 0, 0, :now, :now, NULL) ON CONFLICT (run_key) DO NOTHING")
        .param("run", runKey)
        .param("now", JdbcSupport.ts(now))
        .update();
    return run(runKey).orElseThrow();
  }

  @Override
  public RunRow completeRun(String runKey, int importedCount, int rejectedCount, Instant now) {
    int n =
        jdbc.sql(
                "UPDATE learning.learning_backfill_run SET status = 'completed', imported_count = :imported,"
                    + " rejected_count = :rejected, updated_at = :now, completed_at = :now WHERE run_key = :run")
            .param("run", runKey)
            .param("imported", importedCount)
            .param("rejected", rejectedCount)
            .param("now", JdbcSupport.ts(now))
            .update();
    if (n != 1) {
      throw new IllegalStateException("no backfill run " + runKey);
    }
    return run(runKey).orElseThrow();
  }

  @Override
  public Optional<RunRow> run(String runKey) {
    return jdbc.sql("SELECT * FROM learning.learning_backfill_run WHERE run_key = :run")
        .param("run", runKey)
        .query(
            (rs, i) ->
                new RunRow(
                    rs.getString("run_key"),
                    "completed".equals(rs.getString("status")) ? RunStatus.COMPLETED : RunStatus.IN_PROGRESS,
                    rs.getInt("imported_count"),
                    rs.getInt("rejected_count"),
                    JdbcSupport.instant(rs, "started_at"),
                    JdbcSupport.instant(rs, "updated_at"),
                    JdbcSupport.instant(rs, "completed_at")))
        .optional();
  }

  @Override
  public CheckpointRow beginLearner(String runKey, UUID userId, StreamWatermark watermark, Instant now) {
    jdbc.sql(
            "INSERT INTO learning.learning_backfill_checkpoint AS c (run_key, user_id, status, rejection_reason, watermark,"
                + " started_at, updated_at, completed_at) VALUES (:run, :user, 'in_progress', NULL, CAST(:wm AS jsonb), :now, :now,"
                + " NULL) ON CONFLICT (run_key, user_id) DO UPDATE SET watermark = EXCLUDED.watermark,"
                + " updated_at = EXCLUDED.updated_at WHERE c.status = 'in_progress'")
        .param("run", runKey)
        .param("user", userId)
        .param("wm", watermark.toJson())
        .param("now", JdbcSupport.ts(now))
        .update();
    return checkpoint(runKey, userId).orElseThrow();
  }

  @Override
  public CheckpointRow completeLearner(String runKey, UUID userId, Instant now) {
    int n =
        jdbc.sql(
                "UPDATE learning.learning_backfill_checkpoint SET status = 'completed', updated_at = :now, completed_at = :now"
                    + " WHERE run_key = :run AND user_id = :user AND status = 'in_progress'")
            .param("run", runKey)
            .param("user", userId)
            .param("now", JdbcSupport.ts(now))
            .update();
    if (n != 1) {
      throw new IllegalStateException("the learner's checkpoint is not in progress in run " + runKey);
    }
    return checkpoint(runKey, userId).orElseThrow();
  }

  @Override
  public CheckpointRow rejectLearner(String runKey, UUID userId, RejectionReason reason, StreamWatermark watermark, Instant now) {
    jdbc.sql(
            "INSERT INTO learning.learning_backfill_checkpoint AS c (run_key, user_id, status, rejection_reason, watermark,"
                + " started_at, updated_at, completed_at) VALUES (:run, :user, 'rejected', :reason, CAST(:wm AS jsonb), :now, :now,"
                + " NULL) ON CONFLICT (run_key, user_id) DO UPDATE SET status = 'rejected', rejection_reason = EXCLUDED.rejection_reason,"
                + " watermark = EXCLUDED.watermark, updated_at = EXCLUDED.updated_at, completed_at = NULL"
                + " WHERE c.status = 'in_progress'")
        .param("run", runKey)
        .param("user", userId)
        .param("reason", reason.name())
        .param("wm", watermark.toJson())
        .param("now", JdbcSupport.ts(now))
        .update();
    return checkpoint(runKey, userId).orElseThrow();
  }

  @Override
  public Optional<CheckpointRow> checkpoint(String runKey, UUID userId) {
    return jdbc.sql("SELECT " + CHECKPOINT_COLUMNS + " FROM learning.learning_backfill_checkpoint WHERE run_key = :run AND user_id = :user")
        .param("run", runKey)
        .param("user", userId)
        .query((rs, i) -> map(rs))
        .optional();
  }

  @Override
  public Optional<CheckpointRow> latestCompleted(UUID userId) {
    return jdbc.sql(
            "SELECT " + CHECKPOINT_COLUMNS + " FROM learning.learning_backfill_checkpoint WHERE user_id = :user AND status = 'completed'"
                + " ORDER BY (watermark ->> 'learningFactStream')::bigint DESC, completed_at DESC, run_key DESC LIMIT 1")
        .param("user", userId)
        .query((rs, i) -> map(rs))
        .optional();
  }

  /** The learner's most recent checkpoint of any status (latest {@code updated_at}, then run key). */
  public Optional<CheckpointRow> latestAny(UUID userId) {
    return jdbc.sql(
            "SELECT " + CHECKPOINT_COLUMNS + " FROM learning.learning_backfill_checkpoint WHERE user_id = :user"
                + " ORDER BY updated_at DESC, run_key DESC LIMIT 1")
        .param("user", userId)
        .query((rs, i) -> map(rs))
        .optional();
  }

  /** Counts of a run's checkpoints: {@code [completed, rejected]}. */
  public int[] counts(String runKey) {
    return jdbc.sql(
            "SELECT count(*) FILTER (WHERE status = 'completed') AS completed, count(*) FILTER (WHERE status = 'rejected') AS rejected"
                + " FROM learning.learning_backfill_checkpoint WHERE run_key = :run")
        .param("run", runKey)
        .query((rs, i) -> new int[] {rs.getInt("completed"), rs.getInt("rejected")})
        .single();
  }

  static CheckpointRow map(ResultSet rs) throws SQLException {
    String reason = rs.getString("rejection_reason");
    return new CheckpointRow(
        rs.getString("run_key"),
        JdbcSupport.uuid(rs, "user_id"),
        CheckpointStatus.valueOf(rs.getString("status").toUpperCase(java.util.Locale.ROOT)),
        reason == null ? null : RejectionReason.valueOf(reason),
        watermark(rs.getString("watermark")),
        JdbcSupport.instant(rs, "started_at"),
        JdbcSupport.instant(rs, "updated_at"),
        JdbcSupport.instant(rs, "completed_at"));
  }

  static StreamWatermark watermark(String json) {
    try {
      JsonNode n = JSON.readTree(json);
      return new StreamWatermark(
          n.get("studySessionStream").asLong(), n.get("reviewItemStream").asLong(), n.get("learningFactStream").asLong());
    } catch (IOException | RuntimeException e) {
      throw new IllegalStateException("unreadable checkpoint watermark", e);
    }
  }
}
