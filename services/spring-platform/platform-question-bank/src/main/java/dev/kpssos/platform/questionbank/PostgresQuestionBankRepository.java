package dev.kpssos.platform.questionbank;

import java.util.Objects;
import java.util.OptionalInt;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * PostgreSQL adapter for {@link QuestionBankRepository}, bound to the Question Bank context's OWN
 * runtime {@code ContextBoundDataSource} ({@code search_path} pinned to {@code question_bank},
 * non-privileged role). It never reaches the foundation {@code RuntimeDatabase} or a sibling schema.
 *
 * <p>Explicit SQL only ({@link JdbcClient}); no JPA / Hibernate. Table names are only ever taken from
 * the closed {@link QuestionBankSchema} set — never from caller text — and the secret table is
 * refused before any SQL is built.
 */
public class PostgresQuestionBankRepository implements QuestionBankRepository {

  private final JdbcClient jdbc;

  public PostgresQuestionBankRepository(DataSource dataSource) {
    this.jdbc = JdbcClient.create(dataSource);
  }

  @Override
  public long countRows(String table) {
    if (!QuestionBankSchema.isKnownTable(table) || table.equals(QuestionBankSchema.SECRET_TABLE)) {
      throw new IllegalArgumentException("not a question_bank table readable by the runtime role");
    }
    return jdbc.sql("SELECT count(*)::bigint FROM question_bank." + table).query(Long.class).single();
  }

  @Override
  public OptionalInt latestPublishSequence(UUID questionId) {
    Objects.requireNonNull(questionId, "questionId");
    Integer latest =
        jdbc.sql("SELECT COALESCE(max(publish_sequence), 0) FROM question_bank.question_version WHERE question_id = ?::uuid")
            .param(questionId.toString())
            .query(Integer.class)
            .single();
    return latest == null || latest == 0 ? OptionalInt.empty() : OptionalInt.of(latest);
  }
}
