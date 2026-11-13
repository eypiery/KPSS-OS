package dev.kpssos.platform.questionbank.derivation;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.questionbank.QuestionBankModule;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * THE one SQL reader of {@code question_bank.question_version_secret} (decision T6), bound to the SECURE DataSource
 * ({@code kpss_question_bank_secure}: SELECT on that one table and nothing else in the schema). The runtime role can
 * never read this table (V017 grants it INSERT only), so binding the runtime pool here fails at construction instead of
 * at the first query.
 */
public final class PostgresQuestionVersionSecretReader implements QuestionVersionSecretReader {

  private static final String SQL =
      "SELECT question_version_id::text, answer_key::text, rubric::text, unreleased_rationale"
          + " FROM question_bank.question_version_secret WHERE question_version_id = ?::uuid";

  private final JdbcClient jdbc;
  private final ObjectMapper objectMapper;

  /**
   * @throws IllegalArgumentException when {@code secure} is not the Question Bank secure reader pool ({@value
   *     QuestionBankModule#SECURE_CONTEXT_NAME})
   */
  public PostgresQuestionVersionSecretReader(ContextBoundDataSource secure, ObjectMapper objectMapper) {
    Objects.requireNonNull(secure, "secure");
    if (!QuestionBankModule.SECURE_CONTEXT_NAME.equals(secure.contextName())) {
      throw new IllegalArgumentException("the answer key is read through the Question Bank SECURE DataSource only (decision T6)");
    }
    this.jdbc = JdbcClient.create(secure.dataSource());
    this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
  }

  @Override
  public Optional<QuestionVersionSecretRecord> find(UUID questionVersionId) {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    return jdbc.sql(SQL).param(questionVersionId.toString()).query((rs, n) -> row(rs)).optional();
  }

  private QuestionVersionSecretRecord row(ResultSet rs) throws SQLException {
    JsonNode key = parse(rs.getString(2));
    JsonNode correct = key.get("correctOptionId");
    if (!key.isObject() || key.size() != 1 || correct == null || !correct.isTextual()) {
      throw new QuestionArtifactDerivationException("a stored answer key is not {correctOptionId}");
    }
    String rubric = rs.getString(3);
    JsonNode rubricNode = rubric == null ? null : parse(rubric);
    if (rubricNode != null && !rubricNode.isObject()) throw new QuestionArtifactDerivationException("a stored rubric is not a JSON object");
    return new QuestionVersionSecretRecord(
        UUID.fromString(rs.getString(1)), UUID.fromString(correct.asText()), (ObjectNode) rubricNode, rs.getString(4));
  }

  private JsonNode parse(String text) {
    try {
      return objectMapper.readTree(text);
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("a stored answer-key JSON value does not parse", e);
    }
  }
}
