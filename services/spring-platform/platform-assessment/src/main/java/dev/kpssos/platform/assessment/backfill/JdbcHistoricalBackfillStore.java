package dev.kpssos.platform.assessment.backfill;

import dev.kpssos.platform.assessment.store.MappingStatus;
import dev.kpssos.platform.assessment.store.ResultOrigin;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Objects;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.UUID;
import javax.sql.DataSource;

/**
 * The JDBC writer of the historical backfill over the import-only {@code assessment-backfill} pool (role {@code
 * kpss_assessment_backfill}: SELECT / INSERT / UPDATE / DELETE on {@code assessment_result}, {@code result_section},
 * {@code result_topic}, {@code backfill_checkpoint} and {@code backfill_user_watermark} only; WAVE9_EXECUTION_BRIEF §2
 * T2 / T3 / T8). It touches nothing else: no attempt table, no {@code grading_key}, no {@code pinned_question}, no outbox.
 *
 * <p><b>One transaction per user.</b> {@link #replaceUserIfChanged} reads the user's stored source watermark and:
 *
 * <ul>
 *   <li>equal to the page's watermark → writes NO data row (the re-run no-op, T8);
 *   <li>greater than the page's watermark → throws (the legacy stream never moves backwards; a stale or reset source is
 *       a defect, never silently applied);
 *   <li>absent or lower → deletes the user's whole {@code MIGRATION_BASELINE} set (sections and topics cascade; the V021
 *       trigger keeps {@code SPRING_ATTEMPT} rows out of reach) and inserts the page's exams with {@code attempt_id NULL},
 *       {@code migrated_at} set, {@code id = legacy exams.id} (D-W9-5), then upserts the watermark.
 * </ul>
 *
 * In the same transaction the run's checkpoint advances to this user ({@code after_user_id}), so a crash leaves neither a
 * partial user nor a checkpoint ahead of the data; a resumed run restarts after the last committed user. When a pass
 * reaches the end of the source, {@link #markPassCompleted} clears {@code after_user_id}, so the next run of the same key
 * walks every user again (watermark no-op for unchanged users; later legacy deletions are picked up).
 */
public final class JdbcHistoricalBackfillStore implements HistoricalBackfillStore {

  /** {@code assessment_result.origin} of every row this store writes or deletes. */
  public static final String ORIGIN = ResultOrigin.MIGRATION_BASELINE.wire();

  private static final String MAPPED = MappingStatus.MAPPED.wire();
  private static final String UNMAPPED = MappingStatus.UNMAPPED.wire();

  private static final String SELECT_WATERMARK =
      "SELECT source_watermark FROM assessment.backfill_user_watermark WHERE user_id = ?";
  private static final String DELETE_BASELINE =
      "DELETE FROM assessment.assessment_result WHERE user_id = ? AND origin = '" + ORIGIN + "'";
  private static final String INSERT_RESULT =
      "INSERT INTO assessment.assessment_result (id, origin, user_id, preparation_id, exam_version_id, result_date, name,"
          + " publisher, legacy_type, duration_min, total_questions, note, legacy_created_at, legacy_updated_at,"
          + " source_watermark, migrated_at) VALUES (?, '" + ORIGIN + "', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
  private static final String INSERT_SECTION =
      "INSERT INTO assessment.result_section (result_id, section_key, curriculum_subject_id, mapping_status, correct, wrong,"
          + " blank, net) VALUES (?, ?, ?, ?, ?, ?, ?, ?)";
  private static final String INSERT_TOPIC =
      "INSERT INTO assessment.result_topic (result_id, legacy_topic_id, curriculum_topic_id, mapping_status, correct, wrong,"
          + " blank) VALUES (?, ?, ?, ?, ?, ?, ?)";
  private static final String UPSERT_WATERMARK =
      "INSERT INTO assessment.backfill_user_watermark (user_id, source_watermark, imported_at) VALUES (?, ?, ?)"
          + " ON CONFLICT (user_id) DO UPDATE SET source_watermark = EXCLUDED.source_watermark, imported_at = EXCLUDED.imported_at";
  private static final String SELECT_CHECKPOINT =
      "SELECT after_user_id, pages, imported, skipped_ineligible FROM assessment.backfill_checkpoint WHERE run_key = ?";
  private static final String ADVANCE_CHECKPOINT =
      "INSERT INTO assessment.backfill_checkpoint AS c (run_key, after_user_id, pages, imported, skipped_ineligible, updated_at)"
          + " VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (run_key) DO UPDATE SET after_user_id = EXCLUDED.after_user_id,"
          + " pages = c.pages + EXCLUDED.pages, imported = c.imported + EXCLUDED.imported,"
          + " skipped_ineligible = c.skipped_ineligible + EXCLUDED.skipped_ineligible, updated_at = EXCLUDED.updated_at";

  private static final String COMPLETE_PASS =
      "UPDATE assessment.backfill_checkpoint SET after_user_id = NULL, updated_at = ? WHERE run_key = ?";

  private final DataSource dataSource;

  public JdbcHistoricalBackfillStore(DataSource backfillDataSource) {
    this.dataSource = Objects.requireNonNull(backfillDataSource, "backfillDataSource");
  }

  @Override
  public Optional<Checkpoint> checkpoint(String runKey) {
    try (Connection c = dataSource.getConnection();
        PreparedStatement ps = c.prepareStatement(SELECT_CHECKPOINT)) {
      ps.setString(1, runKey);
      try (ResultSet rs = ps.executeQuery()) {
        if (!rs.next()) return Optional.empty();
        return Optional.of(new Checkpoint(rs.getObject(1, UUID.class), rs.getLong(2), rs.getLong(3), rs.getLong(4)));
      }
    } catch (SQLException e) {
      throw new IllegalStateException("the backfill checkpoint could not be read", e);
    }
  }

  @Override
  public void markPassCompleted(String runKey, Instant now) {
    inTransaction(c -> {
      try (PreparedStatement ps = c.prepareStatement(COMPLETE_PASS)) {
        ps.setObject(1, utc(now));
        ps.setString(2, runKey);
        ps.executeUpdate();
      }
      return null;
    });
  }

  @Override
  public void advancePast(String runKey, UUID userId, boolean pageCompleted, boolean skipped, Instant now) {
    inTransaction(c -> {
      advance(c, runKey, userId, pageCompleted ? 1 : 0, 0, skipped ? 1 : 0, now);
      return null;
    });
  }

  @Override
  public UserOutcome replaceUserIfChanged(
      String runKey,
      HistoricalBaselinePage.User user,
      boolean pageCompleted,
      BaselineAttribution attribution,
      LegacyCurriculumMapping mapping,
      Instant migratedAt) {
    UUID preparationId = attribution.preparationId(user.userId());
    return inTransaction(c -> {
      OptionalLong stored = storedWatermark(c, user.userId());
      if (stored.isPresent() && stored.getAsLong() > user.watermark()) {
        throw new IllegalStateException("the legacy source watermark moved backwards for a user; nothing replaced");
      }
      if (stored.isPresent() && stored.getAsLong() == user.watermark()) {
        advance(c, runKey, user.userId(), pageCompleted ? 1 : 0, 0, 0, migratedAt);
        return UserOutcome.UNCHANGED;
      }
      int deleted;
      try (PreparedStatement ps = c.prepareStatement(DELETE_BASELINE)) {
        ps.setObject(1, user.userId());
        deleted = ps.executeUpdate();
      }
      for (HistoricalExamRecord exam : user.exams()) {
        insertExam(c, exam, preparationId, attribution.examVersionId(), user.watermark(), migratedAt, mapping);
      }
      try (PreparedStatement ps = c.prepareStatement(UPSERT_WATERMARK)) {
        ps.setObject(1, user.userId());
        ps.setLong(2, user.watermark());
        ps.setObject(3, utc(migratedAt));
        ps.executeUpdate();
      }
      advance(c, runKey, user.userId(), pageCompleted ? 1 : 0, 1, 0, migratedAt);
      return new UserOutcome(true, deleted, user.exams().size());
    });
  }

  private static void insertExam(
      Connection c,
      HistoricalExamRecord exam,
      UUID preparationId,
      UUID examVersionId,
      long watermark,
      Instant migratedAt,
      LegacyCurriculumMapping mapping)
      throws SQLException {
    try (PreparedStatement ps = c.prepareStatement(INSERT_RESULT)) {
      ps.setObject(1, exam.id());
      ps.setObject(2, exam.userId());
      ps.setObject(3, preparationId);
      ps.setObject(4, examVersionId);
      ps.setObject(5, exam.date());
      ps.setString(6, exam.name());
      nullableString(ps, 7, exam.publisher());
      ps.setString(8, exam.type());
      if (exam.durationMin() == null) ps.setNull(9, Types.SMALLINT);
      else ps.setShort(9, exam.durationMin().shortValue());
      ps.setShort(10, (short) exam.totalQuestions());
      nullableString(ps, 11, exam.note());
      ps.setObject(12, utc(exam.createdAt()));
      ps.setObject(13, utc(exam.updatedAt()));
      ps.setLong(14, watermark);
      ps.setObject(15, utc(migratedAt));
      ps.executeUpdate();
    }
    if (!exam.subjects().isEmpty()) {
      try (PreparedStatement ps = c.prepareStatement(INSERT_SECTION)) {
        for (HistoricalExamRecord.SubjectResult s : exam.subjects()) {
          Optional<UUID> curriculumSubject = mapping.curriculumSubjectId(s.subjectId());
          ps.setObject(1, exam.id());
          ps.setString(2, s.subjectId());
          ps.setObject(3, curriculumSubject.orElse(null), Types.OTHER);
          ps.setString(4, curriculumSubject.isPresent() ? MAPPED : UNMAPPED);
          ps.setShort(5, (short) s.correct());
          ps.setShort(6, (short) s.wrong());
          ps.setShort(7, (short) s.blank());
          ps.setBigDecimal(8, s.net());
          ps.addBatch();
        }
        ps.executeBatch();
      }
    }
    if (!exam.topics().isEmpty()) {
      try (PreparedStatement ps = c.prepareStatement(INSERT_TOPIC)) {
        for (HistoricalExamRecord.TopicResult t : exam.topics()) {
          Optional<UUID> curriculumTopic = mapping.curriculumTopicId(t.topicId());
          ps.setObject(1, exam.id());
          ps.setString(2, t.topicId());
          ps.setObject(3, curriculumTopic.orElse(null), Types.OTHER);
          ps.setString(4, curriculumTopic.isPresent() ? MAPPED : UNMAPPED);
          ps.setShort(5, (short) t.correctCount());
          ps.setShort(6, (short) t.wrongCount());
          ps.setShort(7, (short) t.blankCount());
          ps.addBatch();
        }
        ps.executeBatch();
      }
    }
  }

  private static OptionalLong storedWatermark(Connection c, UUID userId) throws SQLException {
    try (PreparedStatement ps = c.prepareStatement(SELECT_WATERMARK)) {
      ps.setObject(1, userId);
      try (ResultSet rs = ps.executeQuery()) {
        return rs.next() ? OptionalLong.of(rs.getLong(1)) : OptionalLong.empty();
      }
    }
  }

  private static void advance(Connection c, String runKey, UUID afterUserId, int pages, int imported, int skipped, Instant now)
      throws SQLException {
    try (PreparedStatement ps = c.prepareStatement(ADVANCE_CHECKPOINT)) {
      ps.setString(1, runKey);
      ps.setObject(2, afterUserId);
      ps.setInt(3, pages);
      ps.setInt(4, imported);
      ps.setInt(5, skipped);
      ps.setObject(6, utc(now));
      ps.executeUpdate();
    }
  }

  private static void nullableString(PreparedStatement ps, int index, String value) throws SQLException {
    if (value == null) ps.setNull(index, Types.VARCHAR);
    else ps.setString(index, value);
  }

  private static OffsetDateTime utc(Instant instant) {
    return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
  }

  @FunctionalInterface
  private interface TxWork<T> {
    T apply(Connection c) throws SQLException;
  }

  private <T> T inTransaction(TxWork<T> work) {
    try (Connection c = dataSource.getConnection()) {
      boolean autoCommit = c.getAutoCommit();
      c.setAutoCommit(false);
      try {
        T result = work.apply(c);
        c.commit();
        return result;
      } catch (SQLException | RuntimeException failure) {
        try {
          c.rollback();
        } catch (SQLException rollbackFailure) {
          failure.addSuppressed(rollbackFailure);
        }
        throw failure;
      } finally {
        c.setAutoCommit(autoCommit);
      }
    } catch (SQLException e) {
      throw new IllegalStateException("the historical backfill transaction failed; nothing of this user was written", e);
    }
  }
}
