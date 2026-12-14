package dev.kpssos.platform.assessment.persistence;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.assessment.application.AttemptModel.StoredAttempt;
import dev.kpssos.platform.assessment.application.AttemptStores.AttemptStore;
import dev.kpssos.platform.assessment.application.AttemptStores.ResultRow;
import dev.kpssos.platform.assessment.application.AttemptStores.StoredResult;
import dev.kpssos.platform.assessment.domain.attempt.Answer;
import dev.kpssos.platform.assessment.domain.attempt.Attempt;
import dev.kpssos.platform.assessment.domain.attempt.AttemptStatus;
import dev.kpssos.platform.assessment.domain.grading.SectionTally;
import dev.kpssos.platform.assessment.store.MappingStatus;
import dev.kpssos.platform.assessment.store.ResultOrigin;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W9-E — the attempt, answer, result and outbox rows of the attempt engine over the runtime pool ({@code
 * kpss_assessment_app}, V021 / T3):
 *
 * <ul>
 *   <li>{@code attempt}, {@code attempt_question}, {@code attempt_answer}, {@code assessment_result}, {@code
 *       result_section}, {@code platform_outbox}: SELECT + INSERT;
 *   <li>UPDATE only on {@code attempt(status, submitted_at)} (the submit, and the column grant that lets {@code SELECT …
 *       FOR UPDATE} lock the attempt row) and {@code attempt_answer(selected_option_id, answered_at)} (the re-answer
 *       upsert — V021's trigger refuses it once the attempt is SUBMITTED);
 *   <li>no DELETE, no grading-key read.
 * </ul>
 *
 * Every statement uses a {@link JdbcClient} over the pool, which joins the ambient Spring transaction ({@link
 * JdbcTransactions}), so a service operation's writes commit or roll back together. The outbox row is written by the
 * foundation {@link OutboxStore} into this schema's own {@code platform_outbox} (the pool pins {@code search_path}).
 */
public final class JdbcAttemptStore implements AttemptStore {

  private final JdbcClient jdbc;
  private final OutboxStore outbox;

  public JdbcAttemptStore(DataSource runtime, ObjectMapper json) {
    this.jdbc = JdbcClient.create(Objects.requireNonNull(runtime, "runtime"));
    this.outbox = new OutboxStore(jdbc, Objects.requireNonNull(json, "json"));
  }

  @Override
  public void insert(Attempt attempt, Map<UUID, String> contentHashes) {
    if (attempt.submitted() || !attempt.answers().isEmpty()) {
      throw new IllegalArgumentException("only a new STARTED attempt without answers is inserted");
    }
    jdbc.sql(
            "INSERT INTO attempt (id, user_id, preparation_id, exam_version_id, scoring_policy_id, scoring_policy_hash, status,"
                + " question_count, started_at, submitted_at) VALUES (?, ?, ?, ?, ?, ?, 'STARTED', ?, ?, NULL)")
        .params(
            attempt.id(),
            attempt.userId(),
            attempt.preparationId(),
            attempt.examVersionId(),
            attempt.scoringPolicyId(),
            attempt.scoringPolicyHash(),
            attempt.questionCount(),
            JdbcValues.ts(attempt.startedAt()))
        .update();
    int position = 1;
    for (UUID q : attempt.questionVersionIds()) {
      String hash = Objects.requireNonNull(contentHashes.get(q), "content hash of an attempt question");
      jdbc.sql("INSERT INTO attempt_question (attempt_id, position, question_version_id, content_hash) VALUES (?, ?, ?, ?)")
          .params(attempt.id(), position++, q, hash)
          .update();
    }
  }

  @Override
  public Optional<StoredAttempt> find(UUID userId, UUID attemptId) {
    return read(userId, attemptId, false);
  }

  @Override
  public Optional<StoredAttempt> lock(UUID userId, UUID attemptId) {
    return read(userId, attemptId, true);
  }

  private Optional<StoredAttempt> read(UUID userId, UUID attemptId, boolean forUpdate) {
    Optional<Header> header =
        jdbc.sql(
                "SELECT id, user_id, preparation_id, exam_version_id, scoring_policy_id, scoring_policy_hash, status, question_count,"
                    + " started_at, submitted_at FROM attempt WHERE id = ? AND user_id = ?"
                    + (forUpdate ? " FOR UPDATE" : ""))
            .params(attemptId, userId)
            .query(
                (rs, n) ->
                    new Header(
                        rs.getObject("id", UUID.class),
                        rs.getObject("user_id", UUID.class),
                        rs.getObject("preparation_id", UUID.class),
                        rs.getObject("exam_version_id", UUID.class),
                        rs.getObject("scoring_policy_id", UUID.class),
                        rs.getString("scoring_policy_hash"),
                        AttemptStatus.valueOf(rs.getString("status")),
                        rs.getInt("question_count"),
                        JdbcValues.instant(rs, "started_at"),
                        JdbcValues.instant(rs, "submitted_at")))
            .optional();
    if (header.isEmpty()) return Optional.empty();
    Header h = header.get();
    List<UUID> questions = new ArrayList<>();
    Map<UUID, String> hashes = new HashMap<>();
    int[] expected = {1};
    jdbc.sql("SELECT position, question_version_id, content_hash FROM attempt_question WHERE attempt_id = ? ORDER BY position")
        .param(attemptId)
        .query(
            rs -> {
              if (rs.getInt("position") != expected[0]++) throw new IllegalStateException("attempt " + attemptId + " has a position gap");
              UUID q = rs.getObject("question_version_id", UUID.class);
              questions.add(q);
              hashes.put(q, rs.getString("content_hash"));
            });
    if (questions.size() != h.questionCount()) {
      throw new IllegalStateException("attempt " + attemptId + " stores " + questions.size() + " questions, header says " + h.questionCount());
    }
    Map<UUID, Answer> answers = new HashMap<>();
    jdbc.sql("SELECT question_version_id, selected_option_id, answered_at FROM attempt_answer WHERE attempt_id = ?")
        .param(attemptId)
        .query(
            rs -> {
              UUID q = rs.getObject("question_version_id", UUID.class);
              answers.put(q, new Answer(q, rs.getObject("selected_option_id", UUID.class), JdbcValues.instant(rs, "answered_at")));
            });
    Attempt attempt =
        new Attempt(
            h.id(),
            h.userId(),
            h.preparationId(),
            h.examVersionId(),
            h.scoringPolicyId(),
            h.scoringPolicyHash(),
            h.status(),
            questions,
            answers,
            h.startedAt(),
            h.submittedAt());
    return Optional.of(new StoredAttempt(attempt, hashes));
  }

  @Override
  public void upsertAnswer(UUID attemptId, UUID questionVersionId, UUID selectedOptionId, Instant answeredAt) {
    jdbc.sql(
            "INSERT INTO attempt_answer (attempt_id, question_version_id, selected_option_id, answered_at) VALUES (?, ?, ?, ?)"
                + " ON CONFLICT (attempt_id, question_version_id)"
                + " DO UPDATE SET selected_option_id = EXCLUDED.selected_option_id, answered_at = EXCLUDED.answered_at")
        .params(attemptId, questionVersionId, selectedOptionId, JdbcValues.ts(answeredAt))
        .update();
  }

  @Override
  public void markSubmitted(UUID attemptId, Instant submittedAt) {
    int updated =
        jdbc.sql("UPDATE attempt SET status = 'SUBMITTED', submitted_at = ? WHERE id = ? AND status = 'STARTED'")
            .params(JdbcValues.ts(submittedAt), attemptId)
            .update();
    if (updated != 1) throw new IllegalStateException("attempt " + attemptId + " was not STARTED at submit");
  }

  @Override
  public void insertResult(ResultRow r, List<SectionTally> sections) {
    jdbc.sql(
            "INSERT INTO assessment_result (id, origin, attempt_id, user_id, preparation_id, exam_version_id, result_date, name,"
                + " publisher, legacy_type, duration_min, total_questions, note, scoring_policy_id, legacy_created_at,"
                + " legacy_updated_at, source_watermark, migrated_at)"
                + " VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, NULL, ?, NULL, NULL, NULL, NULL)")
        .params(
            r.resultId(),
            ResultOrigin.SPRING_ATTEMPT.wire(),
            r.attemptId(), r.userId(), r.preparationId(), r.examVersionId(), r.resultDate(), r.name(), r.totalQuestions(), r.scoringPolicyId())
        .update();
    for (SectionTally s : sections) {
      jdbc.sql(
              "INSERT INTO result_section (result_id, section_key, curriculum_subject_id, mapping_status, correct, wrong, blank, net)"
                  + " VALUES (?, ?, NULL, ?, ?, ?, ?, ?)")
          .params(r.resultId(), s.section(), MappingStatus.NOT_APPLICABLE.wire(), s.correct(), s.wrong(), s.blank(), s.net())
          .update();
    }
  }

  @Override
  public Optional<StoredResult> findResult(UUID attemptId) {
    Optional<UUID> resultId =
        jdbc.sql("SELECT id FROM assessment_result WHERE attempt_id = ? AND origin = ?")
            .params(attemptId, ResultOrigin.SPRING_ATTEMPT.wire())
            .query((rs, n) -> rs.getObject("id", UUID.class))
            .optional();
    if (resultId.isEmpty()) return Optional.empty();
    List<SectionTally> sections =
        jdbc.sql("SELECT section_key, correct, wrong, blank, net FROM result_section WHERE result_id = ? ORDER BY section_key COLLATE \"C\"")
            .param(resultId.get())
            .query((rs, n) -> new SectionTally(rs.getString("section_key"), rs.getInt("correct"), rs.getInt("wrong"), rs.getInt("blank"), rs.getBigDecimal("net")))
            .list();
    return Optional.of(new StoredResult(resultId.get(), attemptId, sections));
  }

  @Override
  public void appendOutbox(OutboxEnvelope envelope) {
    outbox.append(envelope);
  }

  private record Header(
      UUID id,
      UUID userId,
      UUID preparationId,
      UUID examVersionId,
      UUID scoringPolicyId,
      String scoringPolicyHash,
      AttemptStatus status,
      int questionCount,
      Instant startedAt,
      Instant submittedAt) {}
}
