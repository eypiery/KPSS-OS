package dev.kpssos.platform.planner.persistence;

import dev.kpssos.platform.planner.store.PlannerOrigin;
import dev.kpssos.platform.planner.store.SealedDayStore;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W8-E — JDBC {@link SealedDayStore} over the two append-only tables {@code planner.planner_sealed_day} and {@code
 * planner.planner_post_seal_change} (V020 tables 3-4, T7, C7). Both are written with {@code INSERT ... ON CONFLICT DO
 * NOTHING} only (no UPDATE ever reaches them, so the V020 append-only trigger never fires on a replay):
 *
 * <ul>
 *   <li>{@link #recordIfAbsent}: the first record of a legacy day wins ({@code UNIQUE legacy_day_id}); a later call for the
 *       same day writes nothing and leaves the record exactly as it was (T7: never updated);
 *   <li>{@link #appendPostSealChange}: idempotent per its origin's V020 key (D-W8-A-15): a LIVE_TAIL row per {@code
 *       (legacy_day_id, source_position)}, a MIGRATION_BASELINE row per {@code (legacy_day_id, COALESCE(legacy_task_id,
 *       nil uuid), source_position = re-baseline watermark)}; a replay writes nothing, and a DIFFERENT change at an
 *       already-used key fails closed ({@link PlannerStoreException#CONFLICT}) instead of being silently dropped.
 * </ul>
 *
 * <p>On {@code planner_post_seal_change} the V020 writer rule lets the runtime role (the shadow, W8-F) append only
 * LIVE_TAIL rows and the backfill role only MIGRATION_BASELINE {@code 'rebaselined'} rows (SQLSTATE 42501 otherwise).
 */
public final class JdbcSealedDayStore implements SealedDayStore {

  /** The nil uuid that keys the day row itself in the MIGRATION_BASELINE post-seal key (V020, D-W8-A-15). */
  private static final String NIL_UUID = "'00000000-0000-0000-0000-000000000000'::uuid";

  /** ON CONFLICT targets inferring exactly the V020 partial unique index of each origin (D-W8-A-15). */
  private static final String LIVE_TAIL_KEY = " ON CONFLICT (legacy_day_id, source_position) WHERE origin = 'LIVE_TAIL' DO NOTHING";

  private static final String REBASELINE_KEY =
      " ON CONFLICT (legacy_day_id, (COALESCE(legacy_task_id, " + NIL_UUID + ")), source_position)"
          + " WHERE origin = 'MIGRATION_BASELINE' DO NOTHING";

  private final JdbcClient jdbc;

  public JdbcSealedDayStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
  }

  @Override
  public boolean recordIfAbsent(SealedDayRecord r) {
    Objects.requireNonNull(r, "record");
    int n =
        jdbc.sql(
                "INSERT INTO planner.planner_sealed_day (sealed_record_id, legacy_day_id, user_id, preparation_id,"
                    + " day_date_token, closed_at_token, seal_origin, day_row_sha256, task_set_sha256, task_count,"
                    + " source_position, origin, migrated_at, recorded_at) VALUES (:id, :day, :user, :prep, :date, :closed,"
                    + " :sealOrigin, :dayRow, :taskSet, :count, :position, :origin, :migrated, :recorded)"
                    + " ON CONFLICT ON CONSTRAINT uq_planner_sealed_day_legacy_day DO NOTHING")
            .param("id", r.sealedRecordId())
            .param("day", r.legacyDayId())
            .param("user", r.userId())
            .param("prep", r.preparationId())
            .param("date", r.dayDateToken())
            .param("closed", r.closedAtToken())
            .param("sealOrigin", r.sealOrigin().name())
            .param("dayRow", r.dayRowSha256())
            .param("taskSet", r.taskSetSha256())
            .param("count", r.taskCount())
            .param("position", r.sourcePosition())
            .param("origin", r.origin().name())
            .param("migrated", JdbcSupport.ts(r.migratedAt()))
            .param("recorded", JdbcSupport.ts(r.recordedAt()))
            .update();
    return n > 0;
  }

  @Override
  public Optional<SealedDayRecord> find(UUID legacyDayId) {
    return jdbc.sql("SELECT * FROM planner.planner_sealed_day WHERE legacy_day_id = :d")
        .param("d", legacyDayId)
        .query((rs, i) -> mapRecord(rs))
        .optional();
  }

  @Override
  public List<SealedDayRecord> sealedOf(UUID userId) {
    return jdbc.sql("SELECT * FROM planner.planner_sealed_day WHERE user_id = :u ORDER BY day_date_token, legacy_day_id")
        .param("u", userId)
        .query((rs, i) -> mapRecord(rs))
        .list();
  }

  @Override
  public boolean appendPostSealChange(PostSealChange c) {
    Objects.requireNonNull(c, "change");
    boolean rebaseline = c.origin() == PlannerOrigin.MIGRATION_BASELINE;
    int n =
        jdbc.sql(
                "INSERT INTO planner.planner_post_seal_change (post_seal_change_id, legacy_day_id, legacy_task_id,"
                    + " source_position, cause, row_sha256_before, row_sha256_after, origin, migrated_at, recorded_at)"
                    + " VALUES (:id, :day, :task, :position, :cause, :before, :after, :origin, :migrated, :recorded)"
                    + (rebaseline ? REBASELINE_KEY : LIVE_TAIL_KEY))
            .param("id", c.postSealChangeId())
            .param("day", c.legacyDayId())
            .param("task", c.legacyTaskId())
            .param("position", c.sourcePosition())
            .param("cause", c.cause().wire())
            .param("before", c.rowSha256Before())
            .param("after", c.rowSha256After())
            .param("origin", c.origin().name())
            .param("migrated", JdbcSupport.ts(c.migratedAt()))
            .param("recorded", JdbcSupport.ts(c.recordedAt()))
            .update();
    if (n > 0) {
      return true;
    }
    String sameKey =
        rebaseline
            ? "SELECT * FROM planner.planner_post_seal_change WHERE origin = 'MIGRATION_BASELINE' AND legacy_day_id = :day"
                + " AND COALESCE(legacy_task_id, " + NIL_UUID + ") = COALESCE(CAST(:task AS uuid), " + NIL_UUID + ")"
                + " AND source_position = :position"
            : "SELECT * FROM planner.planner_post_seal_change WHERE origin = 'LIVE_TAIL' AND legacy_day_id = :day"
                + " AND source_position = :position";
    var lookup = jdbc.sql(sameKey).param("day", c.legacyDayId()).param("position", c.sourcePosition());
    if (rebaseline) {
      lookup = lookup.param("task", c.legacyTaskId());
    }
    PostSealChange existing = lookup.query((rs, i) -> mapChange(rs)).single();
    if (!Objects.equals(existing.legacyTaskId(), c.legacyTaskId())
        || existing.cause() != c.cause()
        || !Objects.equals(existing.rowSha256Before(), c.rowSha256Before())
        || !existing.rowSha256After().equals(c.rowSha256After())) {
      throw new PlannerStoreException(
          "a different post-seal change is already recorded at this post-seal key", PlannerStoreException.CONFLICT, null);
    }
    return false;
  }

  @Override
  public List<PostSealChange> postSealChangesOf(UUID legacyDayId) {
    return jdbc.sql(
            "SELECT * FROM planner.planner_post_seal_change WHERE legacy_day_id = :d"
                + " ORDER BY source_position, origin, legacy_task_id NULLS FIRST")
        .param("d", legacyDayId)
        .query((rs, i) -> mapChange(rs))
        .list();
  }

  static SealedDayRecord mapRecord(ResultSet rs) throws SQLException {
    return new SealedDayRecord(
        JdbcSupport.uuid(rs, "sealed_record_id"),
        JdbcSupport.uuid(rs, "legacy_day_id"),
        JdbcSupport.uuid(rs, "user_id"),
        JdbcSupport.uuid(rs, "preparation_id"),
        rs.getString("day_date_token"),
        rs.getString("closed_at_token"),
        SealOrigin.valueOf(rs.getString("seal_origin")),
        rs.getString("day_row_sha256"),
        rs.getString("task_set_sha256"),
        rs.getInt("task_count"),
        rs.getLong("source_position"),
        JdbcSupport.instant(rs, "migrated_at"),
        JdbcSupport.instant(rs, "recorded_at"));
  }

  static PostSealChange mapChange(ResultSet rs) throws SQLException {
    return new PostSealChange(
        JdbcSupport.uuid(rs, "post_seal_change_id"),
        JdbcSupport.uuid(rs, "legacy_day_id"),
        JdbcSupport.uuid(rs, "legacy_task_id"),
        rs.getLong("source_position"),
        ChangeCause.fromWire(rs.getString("cause")),
        rs.getString("row_sha256_before"),
        rs.getString("row_sha256_after"),
        PlannerOrigin.valueOf(rs.getString("origin")),
        JdbcSupport.instant(rs, "migrated_at"),
        JdbcSupport.instant(rs, "recorded_at"));
  }
}
