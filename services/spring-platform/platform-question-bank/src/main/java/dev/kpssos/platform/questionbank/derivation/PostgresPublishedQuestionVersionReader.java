package dev.kpssos.platform.questionbank.derivation;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.questionbank.QuestionBankModule;
import dev.kpssos.platform.questionbank.delivery.DeliveryOption;
import dev.kpssos.platform.questionbank.domain.Difficulty;
import dev.kpssos.platform.questionbank.domain.QuestionOrigin;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Reads the learner-safe {@code question_version} row joined with its question's subject, over the context's RUNTIME
 * DataSource ({@code kpss_question_bank_app}: SELECT on {@code question_version} / {@code question}, never on the answer
 * key). Explicit SQL, one bind parameter, the table names literals of the closed V017 set.
 */
public final class PostgresPublishedQuestionVersionReader implements PublishedQuestionVersionReader {

  private static final String SQL =
      "SELECT v.id::text, v.question_id::text, v.publish_sequence, v.origin, q.subject, v.stem, v.options::text, v.difficulty,"
          + " array_to_json(v.concept_ids)::text, v.rationale_release_policy, v.released_rationale, v.content_hash, v.published_at"
          + " FROM question_bank.question_version v JOIN question_bank.question q ON q.id = v.question_id WHERE v.id = ?::uuid";

  private final JdbcClient jdbc;
  private final ObjectMapper objectMapper;

  /**
   * @throws IllegalArgumentException when {@code runtime} is not the Question Bank RUNTIME pool (the learner-safe plane is
   *     never read through the secure reader, which has no grant on it anyway)
   */
  public PostgresPublishedQuestionVersionReader(ContextBoundDataSource runtime, ObjectMapper objectMapper) {
    Objects.requireNonNull(runtime, "runtime");
    if (!QuestionBankModule.CONTEXT_NAME.equals(runtime.contextName())) {
      throw new IllegalArgumentException("the version reader binds the Question Bank runtime DataSource only");
    }
    this.jdbc = JdbcClient.create(runtime.dataSource());
    this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
  }

  @Override
  public Optional<LearnerSafeQuestionVersion> find(UUID questionVersionId) {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    return jdbc.sql(SQL).param(questionVersionId.toString()).query((rs, n) -> row(rs)).optional();
  }

  private LearnerSafeQuestionVersion row(ResultSet rs) throws SQLException {
    List<DeliveryOption> options = new ArrayList<>();
    for (JsonNode o : parse(rs.getString(7))) options.add(new DeliveryOption(UUID.fromString(o.get("id").asText()), o.get("text").asText()));
    List<UUID> concepts = new ArrayList<>();
    for (JsonNode c : parse(rs.getString(9))) concepts.add(UUID.fromString(c.asText()));
    String difficulty = rs.getString(8);
    return new LearnerSafeQuestionVersion(
        UUID.fromString(rs.getString(1)),
        UUID.fromString(rs.getString(2)),
        rs.getInt(3),
        QuestionOrigin.valueOf(rs.getString(4)),
        QuestionSubject.fromWire(rs.getString(5)),
        rs.getString(6),
        options,
        difficulty == null ? null : Difficulty.fromWire(difficulty),
        concepts,
        RationaleReleasePolicy.fromWire(rs.getString(10)),
        rs.getString(11),
        rs.getString(12),
        rs.getObject(13, OffsetDateTime.class).toInstant());
  }

  private JsonNode parse(String text) {
    try {
      JsonNode node = objectMapper.readTree(text == null ? "[]" : text);
      if (!node.isArray()) throw new IllegalStateException("a stored question_version array value is not an array");
      return node;
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("a stored question_version JSON value does not parse", e);
    }
  }
}
