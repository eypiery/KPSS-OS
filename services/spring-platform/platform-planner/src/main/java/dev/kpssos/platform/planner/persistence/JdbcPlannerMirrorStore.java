package dev.kpssos.platform.planner.persistence;

import dev.kpssos.platform.planner.store.PlannerMirrorStore;
import dev.kpssos.platform.planner.store.PlannerOrigin;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W8-E — JDBC {@link PlannerMirrorStore} over {@code planner.planner_program_day}, {@code planner.planner_task} and
 * {@code planner.planner_unmapped} (V020 tables 1, 2, 5).
 *
 * <p><b>Idempotent full-state upsert.</b> {@link #upsertDay} / {@link #upsertTask} insert a row, or replace it only when
 * at least one stored column other than the write-time columns ({@code migrated_at}, {@code mirrored_at}) differs ({@code
 * ON CONFLICT ... DO UPDATE ... WHERE (...) IS DISTINCT FROM (...)}): an identical row writes nothing and keeps its
 * original {@code migrated_at} / {@code mirrored_at}, so a re-run over the same legacy state writes zero rows. Legacy has
 * no delete writer, and neither role holds DELETE on the mirrors (V020 §10), so this store never deletes.
 *
 * <p><b>Monotonic {@code source_position}.</b> A row is replaced only when the incoming {@code source_position} is at
 * least the stored one ({@code AND t.source_position <= EXCLUDED.source_position}). A write whose state is OLDER than the
 * stored row (for example a baseline page read before the shadow applied a newer fact to that row) writes nothing and is
 * refused with {@link PlannerStoreException#STALE_POSITION}, so the caller's transaction rolls back instead of silently
 * moving the mirror back to an older legacy state. An equal position may still rewrite the row (a re-baseline at the same
 * watermark turns a {@code LIVE_TAIL} row back into {@code MIGRATION_BASELINE} with its raw text).
 *
 * <p>Both the backfill role (backfill pool) and the runtime role (shadow) may use it: the V020 grants are SELECT +
 * INSERT + UPDATE on the mirrors and SELECT + INSERT on the quarantine for both.
 */
public final class JdbcPlannerMirrorStore implements PlannerMirrorStore {

  private static final List<String> DAY_COLUMNS =
      List.of(
          "user_id", "preparation_id", "day_date_token", "day_date", "day_number", "phase", "is_buffer", "is_exam_day",
          "is_rest_day", "note", "note_sha256", "note_length", "edit_note", "edit_note_sha256", "edit_note_length",
          "edited_at", "closed_at", "created_at", "updated_at", "row_sha256", "source_position", "origin");

  private static final List<String> TASK_COLUMNS =
      List.of(
          "user_id", "preparation_id", "legacy_day_id", "subject_key", "topic_key", "topic_key_oversize_sha256",
          "topic_key_oversize_length", "curriculum_topic_id", "type", "title", "title_sha256", "title_length",
          "target_questions", "status", "carried_from_task_id", "carry_count", "sort_order", "completed_at", "created_at",
          "updated_at", "cancel_note", "cancel_note_sha256", "cancel_note_length", "row_sha256", "source_position", "origin");

  private static final String UPSERT_DAY = upsert("planner_program_day", "legacy_day_id", DAY_COLUMNS);
  private static final String UPSERT_TASK = upsert("planner_task", "legacy_task_id", TASK_COLUMNS);

  private static final String TASK_SELECT =
      "SELECT t.* FROM planner.planner_task t LEFT JOIN planner.planner_program_day d ON d.legacy_day_id = t.legacy_day_id";
  private static final String TASK_ORDER = " ORDER BY d.day_date_token NULLS LAST, t.sort_order, t.legacy_task_id";

  private final JdbcClient jdbc;

  public JdbcPlannerMirrorStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
  }

  /**
   * {@code INSERT ... ON CONFLICT (key) DO UPDATE SET <every column> ... WHERE (stored columns) IS DISTINCT FROM (new
   * columns) AND stored source_position <= new source_position}. {@code migrated_at} / {@code mirrored_at} are written on
   * insert and on a real change only.
   */
  private static String upsert(String table, String key, List<String> columns) {
    StringBuilder cols = new StringBuilder(key);
    StringBuilder vals = new StringBuilder(":" + key);
    StringBuilder set = new StringBuilder();
    StringBuilder stored = new StringBuilder();
    StringBuilder incoming = new StringBuilder();
    for (String c : columns) {
      cols.append(", ").append(c);
      vals.append(", :").append(c);
      set.append(c).append(" = EXCLUDED.").append(c).append(", ");
      if (stored.length() > 0) {
        stored.append(", ");
        incoming.append(", ");
      }
      stored.append("t.").append(c);
      incoming.append("EXCLUDED.").append(c);
    }
    cols.append(", migrated_at, mirrored_at");
    vals.append(", :migrated_at, :mirrored_at");
    set.append("migrated_at = EXCLUDED.migrated_at, mirrored_at = EXCLUDED.mirrored_at");
    return "INSERT INTO planner." + table + " AS t (" + cols + ") VALUES (" + vals + ") ON CONFLICT (" + key
        + ") DO UPDATE SET " + set + " WHERE (" + stored + ") IS DISTINCT FROM (" + incoming + ")"
        + " AND t.source_position <= EXCLUDED.source_position";
  }

  /**
   * After an upsert that wrote nothing: refuses (fail closed) when the stored row is at a higher {@code source_position}
   * than the incoming state; otherwise the row was unchanged. The conflicting upsert locked the row, so this read sees the
   * row the upsert compared against.
   */
  private void refuseIfStale(String table, String key, UUID id, long incomingPosition) {
    Long stored =
        jdbc.sql("SELECT source_position FROM planner." + table + " WHERE " + key + " = :id")
            .param("id", id)
            .query(Long.class)
            .optional()
            .orElse(null);
    if (stored != null && stored > incomingPosition) {
      throw new PlannerStoreException(
          "the stored " + table + " row is at source_position " + stored + ", newer than the incoming " + incomingPosition
              + "; refusing to move it back",
          PlannerStoreException.STALE_POSITION,
          null);
    }
  }

  @Override
  public boolean upsertDay(ProgramDayMirror d, Instant now) {
    Objects.requireNonNull(d, "day");
    Objects.requireNonNull(now, "now");
    int n =
        jdbc.sql(UPSERT_DAY)
            .param("legacy_day_id", d.legacyDayId())
            .param("user_id", d.userId())
            .param("preparation_id", d.preparationId())
            .param("day_date_token", d.dayDateToken())
            .param("day_date", d.dayDate())
            .param("day_number", (short) d.dayNumber())
            .param("phase", d.phase())
            .param("is_buffer", d.isBuffer())
            .param("is_exam_day", d.isExamDay())
            .param("is_rest_day", d.isRestDay())
            .param("note", d.note())
            .param("note_sha256", JdbcSupport.sha(d.noteDigest()))
            .param("note_length", JdbcSupport.length(d.noteDigest()))
            .param("edit_note", d.editNote())
            .param("edit_note_sha256", JdbcSupport.sha(d.editNoteDigest()))
            .param("edit_note_length", JdbcSupport.length(d.editNoteDigest()))
            .param("edited_at", d.editedAt())
            .param("closed_at", d.closedAt())
            .param("created_at", d.createdAt())
            .param("updated_at", d.updatedAt())
            .param("row_sha256", d.rowSha256())
            .param("source_position", d.sourcePosition())
            .param("origin", d.origin().name())
            .param("migrated_at", JdbcSupport.ts(d.migratedAt()))
            .param("mirrored_at", JdbcSupport.ts(now))
            .update();
    if (n == 0) {
      refuseIfStale("planner_program_day", "legacy_day_id", d.legacyDayId(), d.sourcePosition());
    }
    return n > 0;
  }

  @Override
  public boolean upsertTask(TaskMirror t, Instant now) {
    Objects.requireNonNull(t, "task");
    Objects.requireNonNull(now, "now");
    int n =
        jdbc.sql(UPSERT_TASK)
            .param("legacy_task_id", t.legacyTaskId())
            .param("user_id", t.userId())
            .param("preparation_id", t.preparationId())
            .param("legacy_day_id", t.legacyDayId())
            .param("subject_key", t.subjectKey())
            .param("topic_key", t.topicKey())
            .param("topic_key_oversize_sha256", JdbcSupport.sha(t.topicKeyOversize()))
            .param("topic_key_oversize_length", JdbcSupport.length(t.topicKeyOversize()))
            .param("curriculum_topic_id", t.curriculumTopicId())
            .param("type", t.type())
            .param("title", t.title())
            .param("title_sha256", t.titleDigest().sha256())
            .param("title_length", t.titleDigest().length())
            .param("target_questions", t.targetQuestions() == null ? null : t.targetQuestions().shortValue())
            .param("status", t.status())
            .param("carried_from_task_id", t.carriedFromTaskId())
            .param("carry_count", (short) t.carryCount())
            .param("sort_order", (short) t.sortOrder())
            .param("completed_at", t.completedAt())
            .param("created_at", t.createdAt())
            .param("updated_at", t.updatedAt())
            .param("cancel_note", t.cancelNote())
            .param("cancel_note_sha256", JdbcSupport.sha(t.cancelNoteDigest()))
            .param("cancel_note_length", JdbcSupport.length(t.cancelNoteDigest()))
            .param("row_sha256", t.rowSha256())
            .param("source_position", t.sourcePosition())
            .param("origin", t.origin().name())
            .param("migrated_at", JdbcSupport.ts(t.migratedAt()))
            .param("mirrored_at", JdbcSupport.ts(now))
            .update();
    if (n == 0) {
      refuseIfStale("planner_task", "legacy_task_id", t.legacyTaskId(), t.sourcePosition());
    }
    return n > 0;
  }

  @Override
  public Optional<ProgramDayMirror> findDay(UUID legacyDayId) {
    return jdbc.sql("SELECT * FROM planner.planner_program_day WHERE legacy_day_id = :id")
        .param("id", legacyDayId)
        .query((rs, i) -> mapDay(rs))
        .optional();
  }

  @Override
  public Optional<TaskMirror> findTask(UUID legacyTaskId) {
    return jdbc.sql("SELECT * FROM planner.planner_task WHERE legacy_task_id = :id")
        .param("id", legacyTaskId)
        .query((rs, i) -> mapTask(rs))
        .optional();
  }

  @Override
  public List<ProgramDayMirror> daysOf(UUID userId) {
    return jdbc.sql("SELECT * FROM planner.planner_program_day WHERE user_id = :u ORDER BY day_date_token, legacy_day_id")
        .param("u", userId)
        .query((rs, i) -> mapDay(rs))
        .list();
  }

  @Override
  public List<TaskMirror> tasksOf(UUID userId) {
    return jdbc.sql(TASK_SELECT + " WHERE t.user_id = :u" + TASK_ORDER)
        .param("u", userId)
        .query((rs, i) -> mapTask(rs))
        .list();
  }

  @Override
  public List<TaskMirror> tasksOfDay(UUID legacyDayId) {
    return jdbc.sql(TASK_SELECT + " WHERE t.legacy_day_id = :d" + TASK_ORDER)
        .param("d", legacyDayId)
        .query((rs, i) -> mapTask(rs))
        .list();
  }

  @Override
  public UUID recordUnmapped(Unmapped u, Instant now) {
    Objects.requireNonNull(u, "unmapped");
    Objects.requireNonNull(now, "now");
    UUID id = UUID.randomUUID();
    jdbc.sql(
            "INSERT INTO planner.planner_unmapped (unmapped_id, run_key, user_id, legacy_task_id, topic_key_sha256, outcome,"
                + " recorded_at) VALUES (:id, :run, :user, :task, :sha, :outcome, :now)")
        .param("id", id)
        .param("run", u.runKey())
        .param("user", u.userId())
        .param("task", u.legacyTaskId())
        .param("sha", u.topicKeySha256())
        .param("outcome", u.outcome().name())
        .param("now", JdbcSupport.ts(now))
        .update();
    return id;
  }

  @Override
  public List<Unmapped> unmappedOf(String runKey) {
    return jdbc.sql(
            "SELECT run_key, user_id, legacy_task_id, topic_key_sha256, outcome FROM planner.planner_unmapped"
                + " WHERE run_key = :run ORDER BY user_id, legacy_task_id, outcome")
        .param("run", runKey)
        .query(
            (rs, i) ->
                new Unmapped(
                    rs.getString("run_key"),
                    JdbcSupport.uuid(rs, "user_id"),
                    JdbcSupport.uuid(rs, "legacy_task_id"),
                    rs.getString("topic_key_sha256"),
                    UnmappedOutcome.valueOf(rs.getString("outcome"))))
        .list();
  }

  static ProgramDayMirror mapDay(ResultSet rs) throws SQLException {
    return new ProgramDayMirror(
        JdbcSupport.uuid(rs, "legacy_day_id"),
        JdbcSupport.uuid(rs, "user_id"),
        JdbcSupport.uuid(rs, "preparation_id"),
        rs.getString("day_date_token"),
        rs.getObject("day_date", LocalDate.class),
        rs.getInt("day_number"),
        rs.getString("phase"),
        rs.getBoolean("is_buffer"),
        rs.getBoolean("is_exam_day"),
        rs.getBoolean("is_rest_day"),
        rs.getString("note"),
        JdbcSupport.digest(rs, "note"),
        rs.getString("edit_note"),
        JdbcSupport.digest(rs, "edit_note"),
        rs.getString("edited_at"),
        rs.getString("closed_at"),
        rs.getString("created_at"),
        rs.getString("updated_at"),
        rs.getString("row_sha256"),
        rs.getLong("source_position"),
        PlannerOrigin.valueOf(rs.getString("origin")),
        JdbcSupport.instant(rs, "migrated_at"));
  }

  static TaskMirror mapTask(ResultSet rs) throws SQLException {
    return new TaskMirror(
        JdbcSupport.uuid(rs, "legacy_task_id"),
        JdbcSupport.uuid(rs, "user_id"),
        JdbcSupport.uuid(rs, "preparation_id"),
        JdbcSupport.uuid(rs, "legacy_day_id"),
        rs.getString("subject_key"),
        rs.getString("topic_key"),
        JdbcSupport.digest(rs, "topic_key_oversize"),
        JdbcSupport.uuid(rs, "curriculum_topic_id"),
        rs.getString("type"),
        rs.getString("title"),
        JdbcSupport.digest(rs, "title"),
        JdbcSupport.nullableInt(rs, "target_questions"),
        rs.getString("status"),
        JdbcSupport.uuid(rs, "carried_from_task_id"),
        rs.getInt("carry_count"),
        rs.getInt("sort_order"),
        rs.getString("completed_at"),
        rs.getString("created_at"),
        rs.getString("updated_at"),
        rs.getString("cancel_note"),
        JdbcSupport.digest(rs, "cancel_note"),
        rs.getString("row_sha256"),
        rs.getLong("source_position"),
        PlannerOrigin.valueOf(rs.getString("origin")),
        JdbcSupport.instant(rs, "migrated_at"));
  }
}
