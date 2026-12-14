package dev.kpssos.platform.app.assessment.transport;

import dev.kpssos.platform.assessment.store.MappingStatus;
import dev.kpssos.platform.assessment.store.ResultOrigin;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Learner-safe reader of stored results ({@code assessment_result} + {@code result_section}) over the Assessment runtime
 * pool ({@code kpss_assessment_app}, V021 §7).
 *
 * <p>Returns only the verified user's rows as W9-C {@code HistoricalResultView} wire maps (topics, {@code note},
 * timestamps, provenance columns, {@code attempt_id}, {@code scoring_policy_id} and {@code grading_key} are never read
 * or exposed; T10, D-W9-8).
 */
public class AssessmentResultsReader {

  private static final String SELECT_RESULTS =
      "SELECT id, origin, result_date, name, publisher, legacy_type, total_questions"
          + " FROM assessment_result WHERE user_id = ? ORDER BY result_date DESC, id ASC";

  private static final String SELECT_SECTIONS =
      "SELECT s.result_id, s.section_key, s.curriculum_subject_id, s.mapping_status, s.correct, s.wrong, s.blank, s.net"
          + " FROM result_section s"
          + " JOIN assessment_result r ON r.id = s.result_id"
          + " WHERE r.user_id = ?";

  private final JdbcClient jdbc;
  private final TransactionTemplate readTx;

  public AssessmentResultsReader(DataSource runtime) {
    DataSource ds = Objects.requireNonNull(runtime, "runtime");
    this.jdbc = JdbcClient.create(ds);
    this.readTx = new TransactionTemplate(new DataSourceTransactionManager(ds));
    this.readTx.setReadOnly(true);
    this.readTx.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
  }

  /** Subclass hook for hermetic unit tests. */
  protected AssessmentResultsReader() {
    this.jdbc = null;
    this.readTx = null;
  }

  /** All stored results owned by {@code userId}, in descending {@code resultDate} order. */
  public List<Map<String, Object>> listForUser(UUID userId) {
    Objects.requireNonNull(userId, "userId");
    return readTx.execute(status -> queryForUser(userId));
  }

  private List<Map<String, Object>> queryForUser(UUID userId) {
    List<ResultRow> rows =
        jdbc.sql(SELECT_RESULTS)
            .param(userId)
            .query(
                (rs, n) ->
                    new ResultRow(
                        rs.getObject("id", UUID.class),
                        ResultOrigin.fromWire(rs.getString("origin")),
                        rs.getObject("result_date", LocalDate.class),
                        rs.getString("name"),
                        rs.getString("publisher"),
                        rs.getString("legacy_type"),
                        rs.getInt("total_questions")))
            .list();
    if (rows.isEmpty()) {
      return List.of();
    }
    Map<UUID, List<SectionRow>> sectionsByResult = new HashMap<>();
    jdbc.sql(SELECT_SECTIONS)
        .param(userId)
        .query(
            rs -> {
              UUID resultId = rs.getObject("result_id", UUID.class);
              sectionsByResult
                  .computeIfAbsent(resultId, k -> new ArrayList<>())
                  .add(
                      new SectionRow(
                          rs.getString("section_key"),
                          rs.getObject("curriculum_subject_id", UUID.class),
                          MappingStatus.fromWire(rs.getString("mapping_status")),
                          rs.getInt("correct"),
                          rs.getInt("wrong"),
                          rs.getInt("blank"),
                          rs.getBigDecimal("net")));
            });

    List<Map<String, Object>> out = new ArrayList<>(rows.size());
    for (ResultRow row : rows) {
      List<SectionRow> rawSections = sectionsByResult.getOrDefault(row.id(), List.of());
      List<SectionRow> sorted = new ArrayList<>(rawSections);
      sorted.sort(Comparator.comparing(SectionRow::sectionKey));

      List<Map<String, Object>> sections = new ArrayList<>(sorted.size());
      for (SectionRow s : sorted) {
        Map<String, Object> section = new LinkedHashMap<>();
        section.put("sectionKey", s.sectionKey());
        section.put("curriculumSubjectId", s.curriculumSubjectId() == null ? null : s.curriculumSubjectId().toString());
        section.put("mappingStatus", s.mappingStatus().wire());
        section.put("rightCount", s.rightCount());
        section.put("wrongCount", s.wrongCount());
        section.put("blankCount", s.blankCount());
        section.put("net", s.net());
        sections.add(section);
      }

      Map<String, Object> view = new LinkedHashMap<>();
      view.put("id", row.id().toString());
      view.put("origin", row.origin().wire());
      view.put("resultDate", row.resultDate().toString());
      view.put("name", row.name());
      view.put("publisher", row.publisher());
      view.put("type", row.legacyType());
      view.put("totalQuestions", row.totalQuestions());
      view.put("sections", sections);
      out.add(AssessmentLearnerSafety.requireLearnerSafe(view));
    }
    return List.copyOf(out);
  }

  private record ResultRow(
      UUID id, ResultOrigin origin, LocalDate resultDate, String name, String publisher, String legacyType, int totalQuestions) {}

  private record SectionRow(
      String sectionKey,
      UUID curriculumSubjectId,
      MappingStatus mappingStatus,
      int rightCount,
      int wrongCount,
      int blankCount,
      BigDecimal net) {}
}
