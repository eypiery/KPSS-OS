package dev.kpssos.platform.learning.persistence;

import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.LearningOrigin;
import dev.kpssos.platform.learning.store.LegacyMirrorStore;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * W7-E — JDBC {@link LegacyMirrorStore} over the five V019 mirrors (canonical mirror form, T19 / T22).
 *
 * <p>{@link #upsert} keeps the FIRST write's {@code origin} and {@code migrated_at} and changes nothing when the row is
 * already identical (canonical digest, source position and every raw value equal), so an idempotent re-run writes zero
 * rows. A raw free-text value is replaced by the incoming one: a tail write (raw {@code null}) clears it, a baseline /
 * re-baseline write restores it, with an unchanged {@code row_sha256} (T19).
 */
public final class JdbcLegacyMirrorStore implements LegacyMirrorStore {

  private static final String META_INSERT = "row_sha256, source_position, origin, migrated_at, mirrored_at";
  private static final String META_VALUES = ":sha, :pos, :origin, CAST(:migrated AS timestamptz), :mirrored";
  private static final String META_UPDATE = "row_sha256 = EXCLUDED.row_sha256, source_position = EXCLUDED.source_position,"
      + " mirrored_at = EXCLUDED.mirrored_at";

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public JdbcLegacyMirrorStore(DataSource dataSource) {
    this.jdbc = JdbcSupport.jdbc(dataSource);
    this.tx = JdbcSupport.tx(dataSource);
  }

  @Override
  public void upsert(MirrorRow row) {
    Objects.requireNonNull(row, "row");
    JdbcClient.StatementSpec spec =
        switch (row) {
          case StudySession s -> studySession(s);
          case WrongAnswer w -> wrongAnswer(w);
          case SrItem i -> srItem(i);
          case SrReview r -> srReview(r);
          case TopicProgress t -> topicProgress(t);
        };
    MirrorMeta meta = row.meta();
    spec.param("sha", meta.rowSha256())
        .param("pos", meta.sourcePosition())
        .param("origin", meta.origin().name())
        .param("migrated", JdbcSupport.ts(meta.migratedAt()))
        .param("mirrored", JdbcSupport.ts(meta.mirroredAt()))
        .update();
  }

  private JdbcClient.StatementSpec studySession(StudySession s) {
    return jdbc.sql(
            "INSERT INTO learning.legacy_study_session AS t (id, user_id, date, subject_id, topic_id, task_id, question_count,"
                + " correct, wrong, blank, duration_min, source, source_sha256, source_length, created_at, " + META_INSERT + ")"
                + " VALUES (:id, :user, :date, :subject, :topic, CAST(:task AS uuid), :qc, :correct, :wrong, :blank,"
                + " CAST(:duration AS smallint), CAST(:raw AS text), CAST(:rawSha AS text), CAST(:rawLen AS integer), :created, "
                + META_VALUES + ")"
                + " ON CONFLICT (id) DO UPDATE SET user_id = EXCLUDED.user_id, date = EXCLUDED.date,"
                + " subject_id = EXCLUDED.subject_id, topic_id = EXCLUDED.topic_id, task_id = EXCLUDED.task_id,"
                + " question_count = EXCLUDED.question_count, correct = EXCLUDED.correct, wrong = EXCLUDED.wrong,"
                + " blank = EXCLUDED.blank, duration_min = EXCLUDED.duration_min, source = EXCLUDED.source,"
                + " source_sha256 = EXCLUDED.source_sha256, source_length = EXCLUDED.source_length,"
                + " created_at = EXCLUDED.created_at, " + META_UPDATE
                + " WHERE (t.row_sha256, t.source_position, t.user_id, t.source)"
                + " IS DISTINCT FROM (EXCLUDED.row_sha256, EXCLUDED.source_position, EXCLUDED.user_id, EXCLUDED.source)")
        .param("id", s.id())
        .param("user", s.userId())
        .param("date", s.date())
        .param("subject", s.subjectId())
        .param("topic", s.topicId())
        .param("task", s.taskId())
        .param("qc", (short) s.questionCount())
        .param("correct", (short) s.correct())
        .param("wrong", (short) s.wrong())
        .param("blank", (short) s.blank())
        .param("duration", s.durationMin())
        .param("raw", s.source() == null ? null : s.source().raw())
        .param("rawSha", s.source() == null ? null : s.source().sha256())
        .param("rawLen", s.source() == null ? null : s.source().length())
        .param("created", s.createdAt());
  }

  private JdbcClient.StatementSpec wrongAnswer(WrongAnswer w) {
    return jdbc.sql(
            "INSERT INTO learning.legacy_wrong_answer AS t (id, user_id, subject_id, topic_id, has_photo, source, source_sha256,"
                + " source_length, difficulty, mistake_reason, correct_reasoning, correct_reasoning_sha256,"
                + " correct_reasoning_length, tags, tags_sha256, tags_count, status, consecutive_correct, exam_id, created_at,"
                + " updated_at, " + META_INSERT + ")"
                + " VALUES (:id, :user, :subject, :topic, :photo, CAST(:raw AS text), CAST(:rawSha AS text),"
                + " CAST(:rawLen AS integer), :difficulty, :reason, CAST(:cr AS text), :crSha, :crLen, "
                + "CAST(:tags AS text[]), :tagsSha, :tagsCount, :status, :cc, CAST(:exam AS uuid), :created,"
                + " :updated, " + META_VALUES + ")"
                + " ON CONFLICT (id) DO UPDATE SET user_id = EXCLUDED.user_id, subject_id = EXCLUDED.subject_id,"
                + " topic_id = EXCLUDED.topic_id, has_photo = EXCLUDED.has_photo, source = EXCLUDED.source,"
                + " source_sha256 = EXCLUDED.source_sha256, source_length = EXCLUDED.source_length,"
                + " difficulty = EXCLUDED.difficulty, mistake_reason = EXCLUDED.mistake_reason,"
                + " correct_reasoning = EXCLUDED.correct_reasoning, correct_reasoning_sha256 = EXCLUDED.correct_reasoning_sha256,"
                + " correct_reasoning_length = EXCLUDED.correct_reasoning_length, tags = EXCLUDED.tags,"
                + " tags_sha256 = EXCLUDED.tags_sha256, tags_count = EXCLUDED.tags_count, status = EXCLUDED.status,"
                + " consecutive_correct = EXCLUDED.consecutive_correct, exam_id = EXCLUDED.exam_id,"
                + " created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, " + META_UPDATE
                + " WHERE (t.row_sha256, t.source_position, t.user_id, t.source, t.correct_reasoning, t.tags)"
                + " IS DISTINCT FROM (EXCLUDED.row_sha256, EXCLUDED.source_position, EXCLUDED.user_id, EXCLUDED.source,"
                + " EXCLUDED.correct_reasoning, EXCLUDED.tags)")
        .param("id", w.id())
        .param("user", w.userId())
        .param("subject", w.subjectId())
        .param("topic", w.topicId())
        .param("photo", w.hasPhoto())
        .param("raw", w.source() == null ? null : w.source().raw())
        .param("rawSha", w.source() == null ? null : w.source().sha256())
        .param("rawLen", w.source() == null ? null : w.source().length())
        .param("difficulty", w.difficulty())
        .param("reason", w.mistakeReason())
        .param("cr", w.correctReasoning().raw())
        .param("crSha", w.correctReasoning().sha256())
        .param("crLen", w.correctReasoning().length())
        .param("tags", JdbcSupport.textArrayLiteral(w.tags().raw()))
        .param("tagsSha", w.tags().sha256())
        .param("tagsCount", w.tags().count())
        .param("status", w.status())
        .param("cc", (short) w.consecutiveCorrect())
        .param("exam", w.examId())
        .param("created", w.createdAt())
        .param("updated", w.updatedAt());
  }

  private JdbcClient.StatementSpec srItem(SrItem i) {
    return jdbc.sql(
            "INSERT INTO learning.legacy_sr_item AS t (id, user_id, ref_type, topic_id, wrong_answer_id, current_step,"
                + " next_review_date, status, lapse_count, created_at, updated_at, " + META_INSERT + ")"
                + " VALUES (:id, :user, :refType, CAST(:topic AS text), CAST(:wa AS uuid), :step, :due, :status, :lapse, :created,"
                + " :updated, " + META_VALUES + ")"
                + " ON CONFLICT (id) DO UPDATE SET user_id = EXCLUDED.user_id, ref_type = EXCLUDED.ref_type,"
                + " topic_id = EXCLUDED.topic_id, wrong_answer_id = EXCLUDED.wrong_answer_id,"
                + " current_step = EXCLUDED.current_step, next_review_date = EXCLUDED.next_review_date,"
                + " status = EXCLUDED.status, lapse_count = EXCLUDED.lapse_count, created_at = EXCLUDED.created_at,"
                + " updated_at = EXCLUDED.updated_at, " + META_UPDATE
                + " WHERE (t.row_sha256, t.source_position, t.user_id)"
                + " IS DISTINCT FROM (EXCLUDED.row_sha256, EXCLUDED.source_position, EXCLUDED.user_id)")
        .param("id", i.id())
        .param("user", i.userId())
        .param("refType", i.refType())
        .param("topic", i.topicId())
        .param("wa", i.wrongAnswerId())
        .param("step", (short) i.currentStep())
        .param("due", i.nextReviewDate())
        .param("status", i.status())
        .param("lapse", (short) i.lapseCount())
        .param("created", i.createdAt())
        .param("updated", i.updatedAt());
  }

  private JdbcClient.StatementSpec srReview(SrReview r) {
    return jdbc.sql(
            "INSERT INTO learning.legacy_sr_review AS t (id, user_id, sr_item_id, reviewed_at, result, step_before, step_after, "
                + META_INSERT + ") VALUES (:id, :user, :item, :reviewed, :result, :before, :after, " + META_VALUES + ")"
                + " ON CONFLICT (id) DO UPDATE SET user_id = EXCLUDED.user_id, sr_item_id = EXCLUDED.sr_item_id,"
                + " reviewed_at = EXCLUDED.reviewed_at, result = EXCLUDED.result, step_before = EXCLUDED.step_before,"
                + " step_after = EXCLUDED.step_after, " + META_UPDATE
                + " WHERE (t.row_sha256, t.source_position, t.user_id)"
                + " IS DISTINCT FROM (EXCLUDED.row_sha256, EXCLUDED.source_position, EXCLUDED.user_id)")
        .param("id", r.id())
        .param("user", r.userId())
        .param("item", r.srItemId())
        .param("reviewed", r.reviewedAt())
        .param("result", r.result())
        .param("before", (short) r.stepBefore())
        .param("after", (short) r.stepAfter());
  }

  private JdbcClient.StatementSpec topicProgress(TopicProgress t) {
    return jdbc.sql(
            "INSERT INTO learning.legacy_topic_progress AS t (user_id, topic_key, is_completed, mastery_score,"
                + " mastery_components, mastery_components_sha256, mastery_components_length, mastery_calculated,"
                + " mastery_calculated_at, mastery_cause, mastery_position, created_at, " + META_INSERT + ")"
                + " VALUES (:user, :key, :completed, :score, CAST(:raw AS text), CAST(:rawSha AS text), CAST(:rawLen AS integer),"
                + " :calculated, CAST(:calculatedAt AS text), CAST(:cause AS text), CAST(:position AS bigint), :created, "
                + META_VALUES + ")"
                + " ON CONFLICT (user_id, topic_key) DO UPDATE SET is_completed = EXCLUDED.is_completed,"
                + " mastery_score = EXCLUDED.mastery_score, mastery_components = EXCLUDED.mastery_components,"
                + " mastery_components_sha256 = EXCLUDED.mastery_components_sha256,"
                + " mastery_components_length = EXCLUDED.mastery_components_length,"
                + " mastery_calculated = EXCLUDED.mastery_calculated, mastery_calculated_at = EXCLUDED.mastery_calculated_at,"
                + " mastery_cause = EXCLUDED.mastery_cause, mastery_position = EXCLUDED.mastery_position,"
                + " created_at = EXCLUDED.created_at, " + META_UPDATE
                + " WHERE (t.row_sha256, t.source_position, t.mastery_components, t.mastery_calculated_at, t.mastery_cause,"
                + " t.mastery_position) IS DISTINCT FROM (EXCLUDED.row_sha256, EXCLUDED.source_position,"
                + " EXCLUDED.mastery_components, EXCLUDED.mastery_calculated_at, EXCLUDED.mastery_cause,"
                + " EXCLUDED.mastery_position)")
        .param("user", t.userId())
        .param("key", t.topicKey())
        .param("completed", t.isCompleted())
        .param("score", (short) t.masteryScore())
        .param("raw", t.masteryComponents() == null ? null : t.masteryComponents().raw())
        .param("rawSha", t.masteryComponents() == null ? null : t.masteryComponents().sha256())
        .param("rawLen", t.masteryComponents() == null ? null : t.masteryComponents().length())
        .param("calculated", t.masteryCalculated())
        .param("calculatedAt", t.masteryCalculatedAt())
        .param("cause", t.masteryCause())
        .param("position", t.masteryPosition())
        .param("created", t.createdAt());
  }

  @Override
  public boolean delete(LearningDataset dataset, UUID userId, String legacyRef) {
    if (dataset == LearningDataset.TOPIC_PROGRESS) {
      return jdbc.sql("DELETE FROM learning.legacy_topic_progress WHERE user_id = :user AND topic_key = :key")
              .param("user", userId)
              .param("key", legacyRef)
              .update()
          > 0;
    }
    return jdbc.sql("DELETE FROM learning." + dataset.mirrorTable() + " WHERE id = :id AND user_id = :user")
            .param("id", UUID.fromString(legacyRef))
            .param("user", userId)
            .update()
        > 0;
  }

  @Override
  public Optional<MirrorRow> find(LearningDataset dataset, UUID userId, String legacyRef) {
    if (dataset == LearningDataset.TOPIC_PROGRESS) {
      return jdbc.sql("SELECT * FROM learning.legacy_topic_progress WHERE user_id = :user AND topic_key = :key")
          .param("user", userId)
          .param("key", legacyRef)
          .query((rs, n) -> map(dataset, rs))
          .optional();
    }
    UUID id;
    try {
      id = UUID.fromString(legacyRef);
    } catch (IllegalArgumentException e) {
      return Optional.empty();
    }
    return jdbc.sql("SELECT * FROM learning." + dataset.mirrorTable() + " WHERE id = :id AND user_id = :user")
        .param("id", id)
        .param("user", userId)
        .query((rs, n) -> map(dataset, rs))
        .optional();
  }

  @Override
  public List<MirrorRow> listForUser(LearningDataset dataset, UUID userId) {
    String order = dataset == LearningDataset.TOPIC_PROGRESS ? "topic_key" : "id::text";
    return jdbc.sql("SELECT * FROM learning." + dataset.mirrorTable() + " WHERE user_id = :user ORDER BY " + order)
        .param("user", userId)
        .query((rs, n) -> map(dataset, rs))
        .list();
  }

  @Override
  public int deleteAllForUser(UUID userId) {
    Integer deleted =
        tx.execute(
            status -> {
              int n = 0;
              for (LearningDataset d : LearningDataset.values()) {
                n += jdbc.sql("DELETE FROM learning." + d.mirrorTable() + " WHERE user_id = :user").param("user", userId).update();
              }
              return n;
            });
    return deleted == null ? 0 : deleted;
  }

  static MirrorRow map(LearningDataset dataset, ResultSet rs) throws SQLException {
    MirrorMeta meta =
        new MirrorMeta(
            rs.getString("row_sha256"),
            rs.getLong("source_position"),
            LearningOrigin.valueOf(rs.getString("origin")),
            JdbcSupport.instant(rs, "migrated_at"),
            JdbcSupport.instant(rs, "mirrored_at"));
    return switch (dataset) {
      case STUDY_SESSION ->
          new StudySession(
              JdbcSupport.uuid(rs, "id"),
              JdbcSupport.uuid(rs, "user_id"),
              rs.getString("date"),
              rs.getString("subject_id"),
              rs.getString("topic_id"),
              JdbcSupport.uuid(rs, "task_id"),
              rs.getInt("question_count"),
              rs.getInt("correct"),
              rs.getInt("wrong"),
              rs.getInt("blank"),
              JdbcSupport.nullableInt(rs, "duration_min"),
              text(rs, "source"),
              rs.getString("created_at"),
              meta);
      case WRONG_ANSWER ->
          new WrongAnswer(
              JdbcSupport.uuid(rs, "id"),
              JdbcSupport.uuid(rs, "user_id"),
              rs.getString("subject_id"),
              rs.getString("topic_id"),
              rs.getBoolean("has_photo"),
              text(rs, "source"),
              rs.getString("difficulty"),
              rs.getString("mistake_reason"),
              text(rs, "correct_reasoning"),
              new DigestedTags(JdbcSupport.nestedTextList(rs, "tags"), rs.getString("tags_sha256"), rs.getInt("tags_count")),
              rs.getString("status"),
              rs.getInt("consecutive_correct"),
              JdbcSupport.uuid(rs, "exam_id"),
              rs.getString("created_at"),
              rs.getString("updated_at"),
              meta);
      case SR_ITEM ->
          new SrItem(
              JdbcSupport.uuid(rs, "id"),
              JdbcSupport.uuid(rs, "user_id"),
              rs.getString("ref_type"),
              rs.getString("topic_id"),
              JdbcSupport.uuid(rs, "wrong_answer_id"),
              rs.getInt("current_step"),
              rs.getString("next_review_date"),
              rs.getString("status"),
              rs.getInt("lapse_count"),
              rs.getString("created_at"),
              rs.getString("updated_at"),
              meta);
      case SR_REVIEW ->
          new SrReview(
              JdbcSupport.uuid(rs, "id"),
              JdbcSupport.uuid(rs, "user_id"),
              JdbcSupport.uuid(rs, "sr_item_id"),
              rs.getString("reviewed_at"),
              rs.getString("result"),
              rs.getInt("step_before"),
              rs.getInt("step_after"),
              meta);
      case TOPIC_PROGRESS ->
          new TopicProgress(
              JdbcSupport.uuid(rs, "user_id"),
              rs.getString("topic_key"),
              rs.getBoolean("is_completed"),
              rs.getInt("mastery_score"),
              text(rs, "mastery_components"),
              rs.getBoolean("mastery_calculated"),
              rs.getString("mastery_calculated_at"),
              rs.getString("mastery_cause"),
              JdbcSupport.nullableLong(rs, "mastery_position"),
              rs.getString("created_at"),
              meta);
    };
  }

  private static DigestedText text(ResultSet rs, String column) throws SQLException {
    String sha = rs.getString(column + "_sha256");
    if (sha == null) {
      return null;
    }
    return new DigestedText(rs.getString(column), sha, rs.getInt(column + "_length"));
  }
}
