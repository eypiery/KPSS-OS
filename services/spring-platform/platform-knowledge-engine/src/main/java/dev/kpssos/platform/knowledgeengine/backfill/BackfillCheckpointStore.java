package dev.kpssos.platform.knowledgeengine.backfill;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Objects;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * SQL over {@code knowledge_engine.backfill_checkpoint} (V016): one row per run key, advanced in the SAME transaction as
 * the unit it covers, so a crash can never leave the cursor ahead of (or behind) the committed rows.
 *
 * <p>Column use: {@code watermark} = the snapshot watermark W the run imports at; {@code last_table} = the phase /
 * last committed snapshot table ({@code null} before the first unit, {@value #PUBLICATION_PHASE} during the baseline
 * publication); {@code last_key} = the opaque resume position (JSON, see {@code AuthoringBackfillService});
 * {@code started_at} = the run's migration time (it is also every baseline {@code published_at} and role-mirror
 * {@code recorded_at}, so a restarted run writes the same values).
 */
public final class BackfillCheckpointStore {

  /** {@code last_table} while the baseline publication phase runs. */
  public static final String PUBLICATION_PHASE = "@publication";

  private final JdbcClient jdbc;

  public BackfillCheckpointStore(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** One checkpoint row. */
  public record Checkpoint(
      String runKey,
      long watermark,
      String lastTable,
      String lastKey,
      long processedCount,
      String status,
      Instant startedAt,
      Instant updatedAt,
      Instant completedAt) {

    public boolean completed() {
      return "completed".equals(status);
    }
  }

  /** Creates the run's checkpoint unless it exists. */
  public void createIfAbsent(String runKey, long watermark, Instant startedAt) {
    Objects.requireNonNull(startedAt, "startedAt");
    OffsetDateTime at = startedAt.atOffset(ZoneOffset.UTC);
    jdbc.sql(
            "INSERT INTO knowledge_engine.backfill_checkpoint"
                + " (run_key, watermark, last_table, last_key, processed_count, status, started_at, updated_at, completed_at)"
                + " VALUES (?, ?, NULL, NULL, 0, 'in_progress', ?, ?, NULL) ON CONFLICT (run_key) DO NOTHING")
        .params(runKey, watermark, at, at)
        .update();
  }

  public Optional<Checkpoint> find(String runKey) {
    return query(runKey, false);
  }

  /** Reads the run's checkpoint with a row lock held to the end of the current transaction. */
  public Optional<Checkpoint> lock(String runKey) {
    return query(runKey, true);
  }

  public void advance(String runKey, String lastTable, String lastKey, long addProcessed, Instant at) {
    int updated =
        jdbc.sql(
                "UPDATE knowledge_engine.backfill_checkpoint SET last_table = ?, last_key = ?,"
                    + " processed_count = processed_count + ?, updated_at = ? WHERE run_key = ? AND status = 'in_progress'")
            .params(lastTable, lastKey, addProcessed, at.atOffset(ZoneOffset.UTC), runKey)
            .update();
    if (updated != 1) {
      throw new IllegalStateException("backfill checkpoint " + runKey + " is not in progress");
    }
  }

  public void complete(String runKey, Instant at) {
    OffsetDateTime when = at.atOffset(ZoneOffset.UTC);
    int updated =
        jdbc.sql(
                "UPDATE knowledge_engine.backfill_checkpoint SET status = 'completed', completed_at = ?, updated_at = ?"
                    + " WHERE run_key = ? AND status = 'in_progress'")
            .params(when, when, runKey)
            .update();
    if (updated != 1) {
      throw new IllegalStateException("backfill checkpoint " + runKey + " is not in progress");
    }
  }

  private Optional<Checkpoint> query(String runKey, boolean forUpdate) {
    return jdbc.sql(
            "SELECT run_key, watermark, last_table, last_key, processed_count, status, started_at, updated_at, completed_at"
                + " FROM knowledge_engine.backfill_checkpoint WHERE run_key = ?"
                + (forUpdate ? " FOR UPDATE" : ""))
        .param(runKey)
        .query(
            (rs, i) ->
                new Checkpoint(
                    rs.getString("run_key"),
                    rs.getLong("watermark"),
                    rs.getString("last_table"),
                    rs.getString("last_key"),
                    rs.getLong("processed_count"),
                    rs.getString("status"),
                    rs.getObject("started_at", OffsetDateTime.class).toInstant(),
                    rs.getObject("updated_at", OffsetDateTime.class).toInstant(),
                    Optional.ofNullable(rs.getObject("completed_at", OffsetDateTime.class)).map(OffsetDateTime::toInstant).orElse(null)))
        .optional();
  }
}
