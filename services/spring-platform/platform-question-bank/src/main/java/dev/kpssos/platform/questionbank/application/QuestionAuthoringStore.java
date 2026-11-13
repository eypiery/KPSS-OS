package dev.kpssos.platform.questionbank.application;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.questionbank.domain.ExamMapping;
import dev.kpssos.platform.questionbank.domain.FourEyes;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import dev.kpssos.platform.questionbank.domain.QuestionBankRole;
import dev.kpssos.platform.questionbank.domain.QuestionOrigin;
import dev.kpssos.platform.questionbank.domain.QuestionStatus;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import dev.kpssos.platform.questionbank.domain.ReviewOutcome;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.EnumSet;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The authoring-workflow SQL of the Question Bank (W5-L), bound to the context's OWN runtime
 * DataSource ({@code kpss_question_bank_app}, {@code search_path} pinned to {@code question_bank}).
 * Explicit SQL only ({@link JdbcClient}, which joins the ambient Spring transaction), every table name
 * a literal of the closed V017 set, every value a bind parameter.
 *
 * <p>It honours exactly the V017 grants: {@code question} is INSERT + column UPDATE of {@code status}
 * / {@code updated_at} (the compare-and-set) — its row lock {@code SELECT … FOR UPDATE} rests on that
 * column UPDATE grant; the history / version tables are INSERT + SELECT; the role log is SELECT only;
 * the answer-key table {@code question_version_secret} is INSERT ONLY (no {@code RETURNING}, no {@code
 * ON CONFLICT}, never a SELECT — decision T6). It never touches a sibling schema.
 */
final class QuestionAuthoringStore {

  /** The locked header of one question. */
  record QuestionRow(UUID id, QuestionSubject subject, QuestionStatus status, QuestionOrigin origin) {}

  /** One stored draft revision: its JSON body and its author. */
  record RevisionRow(int revision, JsonNode body, UUID createdBy) {}

  private final JdbcClient jdbc;
  private final ObjectMapper objectMapper;

  QuestionAuthoringStore(DataSource dataSource, ObjectMapper objectMapper) {
    this.jdbc = JdbcClient.create(Objects.requireNonNull(dataSource, "dataSource"));
    this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
  }

  boolean questionExists(UUID questionId) {
    return jdbc.sql("SELECT EXISTS (SELECT 1 FROM question_bank.question WHERE id = ?::uuid)")
        .param(questionId.toString())
        .query(Boolean.class)
        .single();
  }

  void insertQuestion(UUID questionId, QuestionSubject subject, UUID createdBy, UUID unitOwnerId, UUID domainOwnerId, Instant at) {
    jdbc.sql(
            "INSERT INTO question_bank.question (id, subject, status, origin, created_by, unit_owner_id, domain_owner_id, created_at,"
                + " updated_at) VALUES (?::uuid, ?, ?, ?, ?::uuid, ?::uuid, ?::uuid, ?, ?)")
        .params(
            questionId.toString(),
            subject.wire(),
            QuestionStatus.DRAFT.wire(),
            QuestionOrigin.AUTHORED.wire(),
            createdBy.toString(),
            unitOwnerId.toString(),
            domainOwnerId.toString(),
            utc(at),
            utc(at))
        .update();
  }

  /** Locks the question row for the rest of the transaction (serializes every command per question). */
  Optional<QuestionRow> lockQuestion(UUID questionId) {
    return jdbc.sql("SELECT id::text, subject, status, origin FROM question_bank.question WHERE id = ?::uuid FOR UPDATE")
        .param(questionId.toString())
        .query(
            (rs, n) ->
                new QuestionRow(
                    UUID.fromString(rs.getString(1)),
                    QuestionSubject.fromWire(rs.getString(2)),
                    QuestionStatus.fromWire(rs.getString(3)),
                    QuestionOrigin.valueOf(rs.getString(4))))
        .optional();
  }

  /** The highest draft revision of the question, or 0. */
  int latestRevision(UUID questionId) {
    return jdbc.sql("SELECT COALESCE(max(revision), 0) FROM question_bank.question_draft_revision WHERE question_id = ?::uuid")
        .param(questionId.toString())
        .query(Integer.class)
        .single();
  }

  void insertRevision(UUID questionId, int revision, JsonNode body, UUID createdBy, Instant at) {
    jdbc.sql(
            "INSERT INTO question_bank.question_draft_revision (question_id, revision, body, created_by, created_at)"
                + " VALUES (?::uuid, ?, ?::jsonb, ?::uuid, ?)")
        .params(questionId.toString(), revision, json(body), createdBy.toString(), utc(at))
        .update();
  }

  Optional<RevisionRow> findRevision(UUID questionId, int revision) {
    return jdbc.sql(
            "SELECT revision, body::text, created_by::text FROM question_bank.question_draft_revision"
                + " WHERE question_id = ?::uuid AND revision = ?")
        .params(questionId.toString(), revision)
        .query((rs, n) -> new RevisionRow(rs.getInt(1), parse(rs.getString(2)), UUID.fromString(rs.getString(3))))
        .optional();
  }

  /** Compare-and-set of the status (column-scoped UPDATE). True iff the row still had {@code from}. */
  boolean compareAndSetStatus(UUID questionId, QuestionStatus from, QuestionStatus to, Instant at) {
    int updated =
        jdbc.sql("UPDATE question_bank.question SET status = ?, updated_at = ? WHERE id = ?::uuid AND status = ?")
            .params(to.wire(), utc(at), questionId.toString(), from.wire())
            .update();
    return updated == 1;
  }

  void insertReview(UUID reviewId, UUID questionId, int revision, UUID revisionAuthorId, UUID reviewerId, ReviewOutcome outcome, String note, Instant at) {
    jdbc.sql(
            "INSERT INTO question_bank.question_review (id, question_id, revision, revision_author_id, reviewer_id, outcome, note, created_at)"
                + " VALUES (?::uuid, ?::uuid, ?, ?::uuid, ?::uuid, ?, ?, ?)")
        .params(
            reviewId.toString(),
            questionId.toString(),
            revision,
            revisionAuthorId.toString(),
            reviewerId.toString(),
            outcome.wire(),
            note,
            utc(at))
        .update();
  }

  List<FourEyes.RecordedReview> reviews(UUID questionId, int revision) {
    return jdbc.sql(
            "SELECT reviewer_id::text, revision_author_id::text, outcome FROM question_bank.question_review"
                + " WHERE question_id = ?::uuid AND revision = ? ORDER BY created_at, id")
        .params(questionId.toString(), revision)
        .query(
            (rs, n) ->
                new FourEyes.RecordedReview(
                    UUID.fromString(rs.getString(1)), UUID.fromString(rs.getString(2)), ReviewOutcome.fromWire(rs.getString(3))))
        .list();
  }

  /** The highest publish sequence of the question, or 0. */
  int latestPublishSequence(UUID questionId) {
    return jdbc.sql("SELECT COALESCE(max(publish_sequence), 0) FROM question_bank.question_version WHERE question_id = ?::uuid")
        .param(questionId.toString())
        .query(Integer.class)
        .single();
  }

  /** The learner-safe version row (no answer key can be stored here: V017 {@code is_learner_option_list}). */
  void insertVersion(PublishedQuestionVersion v, Integer sourceRevision, UUID publishedBy) {
    jdbc.sql(
            "INSERT INTO question_bank.question_version (id, question_id, publish_sequence, origin, source_revision, stem, options,"
                + " difficulty, concept_ids, rationale_release_policy, released_rationale, content_hash, published_at, published_by)"
                + " VALUES (?::uuid, ?::uuid, ?, ?, ?, ?, ?::jsonb, ?, ?::uuid[], ?, ?, ?, ?, ?::uuid)")
        .params(
            v.questionVersionId().toString(),
            v.questionId().toString(),
            v.publishSequence(),
            v.origin().wire(),
            sourceRevision,
            v.stem(),
            json(v.optionsJson()),
            v.difficulty() == null ? null : v.difficulty().wire(),
            uuidArrayLiteral(v.conceptIds()),
            v.rationaleReleasePolicy().wire(),
            v.releasedRationale(),
            v.contentHash(),
            utc(v.publishedAt()),
            publishedBy == null ? null : publishedBy.toString())
        .update();
  }

  /** The answer-key row — INSERT ONLY: the runtime role can never read it back (T6). */
  void insertSecret(PublishedQuestionVersion v, Instant at) {
    jdbc.sql(
            "INSERT INTO question_bank.question_version_secret (question_version_id, answer_key, rubric, unreleased_rationale, created_at)"
                + " VALUES (?::uuid, ?::jsonb, ?::jsonb, ?, ?)")
        .params(
            v.questionVersionId().toString(),
            json(v.answerKey()),
            v.rubric() == null ? null : json(v.rubric()),
            v.unreleasedRationale(),
            utc(at))
        .update();
  }

  void insertExamMappings(PublishedQuestionVersion v, Instant at) {
    for (ExamMapping m : v.examMappings()) {
      jdbc.sql(
              "INSERT INTO question_bank.question_exam_mapping (question_version_id, exam_version_id, curriculum_subject_id, created_at)"
                  + " VALUES (?::uuid, ?::uuid, ?::uuid, ?)")
          .params(v.questionVersionId().toString(), m.examVersionId().toString(), m.curriculumSubjectId().toString(), utc(at))
          .update();
    }
  }

  /**
   * The user's effective Question Bank roles: for each {@code (user_id, role)} the action of the latest
   * {@code recorded_at} row of the append-only GRANT / REVOKE log (V017, decision D4).
   */
  Set<QuestionBankRole> effectiveRoles(UUID userId) {
    List<String> granted =
        jdbc.sql(
                "SELECT role FROM (SELECT DISTINCT ON (role) role, action FROM question_bank.question_bank_role_grant"
                    + " WHERE user_id = ?::uuid ORDER BY role, recorded_at DESC) latest WHERE action = 'GRANT'")
            .param(userId.toString())
            .query(String.class)
            .list();
    return granted.isEmpty()
        ? EnumSet.noneOf(QuestionBankRole.class)
        : granted.stream().map(QuestionBankRole::fromWire).collect(Collectors.toCollection(() -> EnumSet.noneOf(QuestionBankRole.class)));
  }

  private static OffsetDateTime utc(Instant at) {
    return OffsetDateTime.ofInstant(at, ZoneOffset.UTC);
  }

  private static String uuidArrayLiteral(List<UUID> ids) {
    return ids.stream().map(UUID::toString).collect(Collectors.joining(",", "{", "}"));
  }

  private String json(Object value) {
    try {
      return objectMapper.writeValueAsString(value);
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("question bank JSON serialization failed", e);
    }
  }

  private JsonNode parse(String text) {
    try {
      return objectMapper.readTree(text);
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("a stored question_bank JSON value does not parse", e);
    }
  }
}
