package dev.kpssos.platform.planner.persistence;

import dev.kpssos.platform.planner.store.PlannerBackfillStore;
import dev.kpssos.platform.planner.store.PlannerWatermark;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W8-E — JDBC {@link PlannerBackfillStore} over {@code planner.planner_backfill_run} and {@code
 * planner.planner_backfill_checkpoint} (V020 table 6; the W7-E {@code JdbcBackfillCheckpointStore} pattern).
 *
 * <p>A learner's checkpoint is opened {@code in_progress}, then either completed or rejected. {@link #beginLearner} and
 * {@link #rejectLearner} never reopen or rewrite a completed or rejected checkpoint (the conflicting upsert's {@code WHERE
 * c.status = 'in_progress'} leaves it unchanged, and the backfill skips that learner), so a resumed run neither duplicates
 * nor undoes a finished learner. Writes need the backfill role (the runtime role reads only).
 *
 * <p><b>One open checkpoint per learner.</b> {@link #beginLearner} and {@link #rejectLearner} refuse ({@link
 * PlannerStoreException#CONFLICT}) while ANOTHER run key still holds an {@code in_progress} checkpoint for the learner.
 * V020's {@code planner_shadow_open_cursor} / {@code planner_shadow_require_settled} block the learner's shadow stream on
 * any {@code in_progress} checkpoint of any run, and nothing but resuming its own run key ever closes one; so a new run key
 * that settled the learner beside an abandoned {@code in_progress} checkpoint would leave the shadow blocked for good. The
 * refusal names the run to resume first. (Two runs started at the same instant can still both pass the check; runs are
 * started one at a time by the T12 runner.)
 */
public final class JdbcPlannerBackfillStore implements PlannerBackfillStore {

  private static final String CHECKPOINT_COLUMNS =
      "run_key, user_id, status, rejection_reason, (watermark ->> 'plannerStream')::bigint AS wm_planner_stream,"
          + " (watermark ->> 'plannerFactStream')::bigint AS wm_planner_fact_stream, started_at, updated_at, completed_at";

  private final JdbcClient jdbc;

  public JdbcPlannerBackfillStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
  }

  @Override
  public RunRow startOrResumeRun(String runKey, Instant now) {
    jdbc.sql(
            "INSERT INTO planner.planner_backfill_run (run_key, status, imported_count, rejected_count, started_at, updated_at,"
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
                "UPDATE planner.planner_backfill_run SET status = 'completed', imported_count = :imported,"
                    + " rejected_count = :rejected, updated_at = :now, completed_at = :now WHERE run_key = :run")
            .param("run", runKey)
            .param("imported", importedCount)
            .param("rejected", rejectedCount)
            .param("now", JdbcSupport.ts(now))
            .update();
    if (n != 1) {
      throw new IllegalStateException("no planner backfill run " + runKey);
    }
    return run(runKey).orElseThrow();
  }

  @Override
  public Optional<RunRow> run(String runKey) {
    return jdbc.sql("SELECT * FROM planner.planner_backfill_run WHERE run_key = :run")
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
  public CheckpointRow beginLearner(String runKey, UUID userId, PlannerWatermark watermark, Instant now) {
    Objects.requireNonNull(watermark, "watermark");
    refuseWhileAnotherRunIsInProgress(runKey, userId);
    jdbc.sql(
            "INSERT INTO planner.planner_backfill_checkpoint AS c (run_key, user_id, status, rejection_reason, watermark,"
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
                "UPDATE planner.planner_backfill_checkpoint SET status = 'completed', updated_at = :now, completed_at = :now"
                    + " WHERE run_key = :run AND user_id = :user AND status = 'in_progress'")
            .param("run", runKey)
            .param("user", userId)
            .param("now", JdbcSupport.ts(now))
            .update();
    if (n != 1) {
      throw new IllegalStateException("the learner's planner checkpoint is not in progress in run " + runKey);
    }
    return checkpoint(runKey, userId).orElseThrow();
  }

  @Override
  public CheckpointRow rejectLearner(String runKey, UUID userId, RejectionReason reason, PlannerWatermark watermark, Instant now) {
    Objects.requireNonNull(reason, "reason");
    Objects.requireNonNull(watermark, "watermark");
    refuseWhileAnotherRunIsInProgress(runKey, userId);
    jdbc.sql(
            "INSERT INTO planner.planner_backfill_checkpoint AS c (run_key, user_id, status, rejection_reason, watermark,"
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
    return jdbc.sql("SELECT " + CHECKPOINT_COLUMNS + " FROM planner.planner_backfill_checkpoint WHERE run_key = :run AND user_id = :user")
        .param("run", runKey)
        .param("user", userId)
        .query((rs, i) -> map(rs))
        .optional();
  }

  @Override
  public List<CheckpointRow> checkpointsOf(String runKey) {
    return jdbc.sql("SELECT " + CHECKPOINT_COLUMNS + " FROM planner.planner_backfill_checkpoint WHERE run_key = :run ORDER BY user_id")
        .param("run", runKey)
        .query((rs, i) -> map(rs))
        .list();
  }

  @Override
  public Optional<CheckpointRow> latestCompleted(UUID userId) {
    return jdbc.sql(
            "SELECT " + CHECKPOINT_COLUMNS + " FROM planner.planner_backfill_checkpoint WHERE user_id = :user AND status = 'completed'"
                + " ORDER BY (watermark ->> 'plannerFactStream')::bigint DESC, completed_at DESC, run_key DESC LIMIT 1")
        .param("user", userId)
        .query((rs, i) -> map(rs))
        .optional();
  }

  /** Fails closed while another run key holds an {@code in_progress} checkpoint for the learner (class javadoc). */
  private void refuseWhileAnotherRunIsInProgress(String runKey, UUID userId) {
    List<String> others =
        jdbc.sql(
                "SELECT run_key FROM planner.planner_backfill_checkpoint WHERE user_id = :user AND status = 'in_progress'"
                    + " AND run_key <> :run ORDER BY run_key")
            .param("user", userId)
            .param("run", runKey)
            .query(String.class)
            .list();
    if (!others.isEmpty()) {
      throw new PlannerStoreException(
          "the learner's planner checkpoint is still in progress in run " + String.join(", ", others)
              + "; resume that run key before settling the learner under run " + runKey,
          PlannerStoreException.CONFLICT,
          null);
    }
  }

  /** Counts of a run's checkpoints: {@code [completed, rejected]}. */
  public int[] counts(String runKey) {
    return jdbc.sql(
            "SELECT count(*) FILTER (WHERE status = 'completed') AS completed, count(*) FILTER (WHERE status = 'rejected') AS rejected"
                + " FROM planner.planner_backfill_checkpoint WHERE run_key = :run")
        .param("run", runKey)
        .query((rs, i) -> new int[] {rs.getInt("completed"), rs.getInt("rejected")})
        .single();
  }

  static CheckpointRow map(ResultSet rs) throws SQLException {
    String reason = rs.getString("rejection_reason");
    return new CheckpointRow(
        rs.getString("run_key"),
        JdbcSupport.uuid(rs, "user_id"),
        CheckpointStatus.valueOf(rs.getString("status").toUpperCase(Locale.ROOT)),
        reason == null ? null : RejectionReason.valueOf(reason),
        new PlannerWatermark(rs.getLong("wm_planner_stream"), rs.getLong("wm_planner_fact_stream")),
        JdbcSupport.instant(rs, "started_at"),
        JdbcSupport.instant(rs, "updated_at"),
        JdbcSupport.instant(rs, "completed_at"));
  }

}
