package dev.kpssos.platform.assessment.persistence;

import dev.kpssos.platform.assessment.application.AttemptModel.GradingKey;
import dev.kpssos.platform.assessment.application.AttemptStores.GradingKeySource;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W9-E — reads immutable grading keys ({@code assessment.grading_key}) through the GRADER pool only ({@code
 * kpss_assessment_grader}: SELECT on {@code grading_key} and nothing else, V021 / T3). The runtime role cannot read this
 * table at all, so a key can never be read through the pool that writes attempts or serves learners. Rows are
 * insert-only (V021 trigger), so a read outside the submit transaction is consistent.
 */
public final class JdbcGradingKeySource implements GradingKeySource {

  private final JdbcClient jdbc;

  public JdbcGradingKeySource(DataSource grader) {
    this.jdbc = JdbcClient.create(Objects.requireNonNull(grader, "grader"));
  }

  @Override
  public Map<UUID, GradingKey> keys(Collection<UUID> questionVersionIds) {
    Map<UUID, GradingKey> out = new HashMap<>();
    if (questionVersionIds.isEmpty()) return out;
    jdbc.sql(
            "SELECT question_version_id, content_hash, correct_option_id FROM grading_key"
                + " WHERE question_version_id = ANY (CAST(? AS uuid[]))")
        .param(JdbcValues.uuidArray(questionVersionIds))
        .query(
            (rs, n) ->
                new GradingKey(
                    rs.getObject("question_version_id", UUID.class), rs.getString("content_hash"), rs.getObject("correct_option_id", UUID.class)))
        .list()
        .forEach(k -> out.put(k.questionVersionId(), k));
    return out;
  }
}
