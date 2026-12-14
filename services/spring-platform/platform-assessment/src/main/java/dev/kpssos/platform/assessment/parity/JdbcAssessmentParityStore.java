package dev.kpssos.platform.assessment.parity;

import dev.kpssos.platform.assessment.backfill.HistoricalBackfillStore;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord.SubjectLine;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord.TopicLine;
import dev.kpssos.platform.assessment.store.ResultOrigin;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * JDBC implementation of {@link AssessmentParityStore} over the backfill pool ({@code kpss_assessment_backfill}, which
 * holds {@code SELECT} on {@code assessment_result}, {@code result_section}, {@code result_topic}, {@code
 * backfill_checkpoint} and {@code backfill_user_watermark}, V021 §7). Read-only: issues SELECTs only.
 */
public final class JdbcAssessmentParityStore implements AssessmentParityStore {

  private static final String BASELINE_ORIGIN = ResultOrigin.MIGRATION_BASELINE.wire();

  private static final String SELECT_CHECKPOINT =
      "SELECT after_user_id, pages, imported, skipped_ineligible FROM assessment.backfill_checkpoint WHERE run_key = ?";

  private static final String SELECT_WATERMARKS =
      "SELECT user_id, source_watermark FROM assessment.backfill_user_watermark";

  private static final String SELECT_BASELINE_USERS =
      "SELECT DISTINCT user_id FROM assessment.assessment_result WHERE origin = ?";

  private static final String SELECT_RESULTS =
      "SELECT id, user_id, preparation_id, exam_version_id, attempt_id, result_date, name, publisher, legacy_type,"
          + " duration_min, total_questions, note, legacy_created_at, legacy_updated_at, source_watermark, migrated_at"
          + " FROM assessment.assessment_result WHERE user_id = ? AND origin = ? ORDER BY result_date, legacy_created_at, id";

  private static final String SELECT_SECTIONS =
      "SELECT s.result_id, s.section_key, s.correct, s.wrong, s.blank, s.net"
          + " FROM assessment.result_section s"
          + " JOIN assessment.assessment_result r ON r.id = s.result_id"
          + " WHERE r.user_id = ? AND r.origin = ?"
          + " ORDER BY s.section_key COLLATE \"C\"";

  private static final String SELECT_TOPICS =
      "SELECT t.result_id, t.legacy_topic_id, t.correct, t.wrong, t.blank"
          + " FROM assessment.result_topic t"
          + " JOIN assessment.assessment_result r ON r.id = t.result_id"
          + " WHERE r.user_id = ? AND r.origin = ?"
          + " ORDER BY t.legacy_topic_id COLLATE \"C\"";

  private final JdbcClient jdbc;

  public JdbcAssessmentParityStore(DataSource dataSource) {
    this.jdbc = JdbcClient.create(Objects.requireNonNull(dataSource, "dataSource"));
  }

  @Override
  public Optional<HistoricalBackfillStore.Checkpoint> checkpoint(String runKey) {
    Objects.requireNonNull(runKey, "runKey");
    return jdbc.sql(SELECT_CHECKPOINT)
        .param(runKey)
        .query(
            (rs, n) ->
                new HistoricalBackfillStore.Checkpoint(
                    rs.getObject("after_user_id", UUID.class),
                    rs.getLong("pages"),
                    rs.getLong("imported"),
                    rs.getLong("skipped_ineligible")))
        .optional();
  }

  @Override
  public Map<UUID, Long> importedUserWatermarks() {
    Map<UUID, Long> out = new LinkedHashMap<>();
    jdbc.sql(SELECT_WATERMARKS)
        .query(
            rs -> {
              out.put(rs.getObject("user_id", UUID.class), rs.getLong("source_watermark"));
            });
    return out;
  }

  @Override
  public Set<UUID> baselineResultUsers() {
    Set<UUID> out = new HashSet<>();
    jdbc.sql(SELECT_BASELINE_USERS)
        .param(BASELINE_ORIGIN)
        .query(
            rs -> {
              out.add(rs.getObject("user_id", UUID.class));
            });
    return out;
  }

  @Override
  public List<StoredBaselineResult> baselineResultsOf(UUID userId) {
    Objects.requireNonNull(userId, "userId");
    Map<UUID, List<SubjectLine>> subjectsByResult = new HashMap<>();
    jdbc.sql(SELECT_SECTIONS)
        .params(userId, BASELINE_ORIGIN)
        .query(
            rs -> {
              UUID resultId = rs.getObject("result_id", UUID.class);
              subjectsByResult
                  .computeIfAbsent(resultId, k -> new ArrayList<>())
                  .add(
                      new SubjectLine(
                          rs.getString("section_key"),
                          rs.getInt("correct"),
                          rs.getInt("wrong"),
                          rs.getInt("blank"),
                          rs.getBigDecimal("net")));
            });

    Map<UUID, List<TopicLine>> topicsByResult = new HashMap<>();
    jdbc.sql(SELECT_TOPICS)
        .params(userId, BASELINE_ORIGIN)
        .query(
            rs -> {
              UUID resultId = rs.getObject("result_id", UUID.class);
              topicsByResult
                  .computeIfAbsent(resultId, k -> new ArrayList<>())
                  .add(
                      new TopicLine(
                          rs.getString("legacy_topic_id"),
                          rs.getInt("correct"),
                          rs.getInt("wrong"),
                          rs.getInt("blank")));
            });

    return jdbc.sql(SELECT_RESULTS)
        .params(userId, BASELINE_ORIGIN)
        .query(
            (rs, n) -> {
              UUID id = rs.getObject("id", UUID.class);
              Number duration = (Number) rs.getObject("duration_min");
              Integer durationMin = duration == null ? null : duration.intValue();
              Instant createdAt = instant(rs.getObject("legacy_created_at", OffsetDateTime.class));
              Instant updatedAt = instant(rs.getObject("legacy_updated_at", OffsetDateTime.class));
              Instant migratedAt = instant(rs.getObject("migrated_at", OffsetDateTime.class));
              HistoricalResultRecord record =
                  new HistoricalResultRecord(
                      id,
                      rs.getObject("user_id", UUID.class),
                      rs.getObject("result_date", LocalDate.class),
                      rs.getString("name"),
                      rs.getString("publisher"),
                      rs.getString("note"),
                      rs.getString("legacy_type"),
                      durationMin,
                      rs.getInt("total_questions"),
                      createdAt,
                      updatedAt,
                      subjectsByResult.getOrDefault(id, List.of()),
                      topicsByResult.getOrDefault(id, List.of()));
              return new StoredBaselineResult(
                  record,
                  rs.getObject("preparation_id", UUID.class),
                  rs.getObject("exam_version_id", UUID.class),
                  rs.getObject("attempt_id", UUID.class),
                  rs.getLong("source_watermark"),
                  migratedAt);
            })
        .list();
  }

  private static Instant instant(OffsetDateTime odt) {
    return odt == null ? null : odt.toInstant();
  }
}
