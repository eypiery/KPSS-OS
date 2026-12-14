package dev.kpssos.platform.assessment.application;

import dev.kpssos.platform.assessment.application.AttemptModel.GradingKey;
import dev.kpssos.platform.assessment.application.AttemptModel.PinnedQuestion;
import dev.kpssos.platform.assessment.application.AttemptModel.StoredAttempt;
import dev.kpssos.platform.assessment.domain.attempt.Attempt;
import dev.kpssos.platform.assessment.domain.grading.SectionTally;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * The persistence the attempt engine needs (W9-E), implemented over JDBC in {@code assessment.persistence}. Two pools are
 * involved and never mixed: every attempt, answer, result and outbox access goes through the runtime pool ({@code
 * kpss_assessment_app}); grading keys are read only through the grader pool ({@code kpss_assessment_grader}, SELECT on
 * {@code grading_key} only, T3).
 */
public final class AttemptStores {

  private AttemptStores() {}

  /** Reads Assessment-owned pinned copies (app role). There is no Question Bank fallback behind it (T5). */
  public interface PinnedQuestionCatalog {

    /** The pinned rows of {@code questionVersionIds} that exist; an absent id is missing from the map. */
    Map<UUID, PinnedQuestion> find(Collection<UUID> questionVersionIds);
  }

  /** Reads immutable grading keys (grader role only). */
  public interface GradingKeySource {

    /** The keys of {@code questionVersionIds} that exist; an absent id is missing from the map. */
    Map<UUID, GradingKey> keys(Collection<UUID> questionVersionIds);
  }

  /** Runs work in ONE local transaction on the runtime pool. */
  public interface Transactions {

    <T> T inTransaction(Supplier<T> work);
  }

  /** Attempt, answer, result and outbox rows (app role). Every method joins the ambient {@link Transactions} transaction. */
  public interface AttemptStore {

    /** Inserts a new STARTED attempt and its ordered questions, each with the content hash it is pinned with. */
    void insert(Attempt attempt, Map<UUID, String> contentHashes);

    /** The attempt {@code attemptId} if {@code userId} owns it, without locking; empty otherwise. */
    Optional<StoredAttempt> find(UUID userId, UUID attemptId);

    /**
     * The attempt {@code attemptId} if {@code userId} owns it, with its {@code attempt} row locked {@code FOR UPDATE}
     * until the surrounding transaction ends, so the answers and submits of one attempt serialize; empty otherwise.
     */
    Optional<StoredAttempt> lock(UUID userId, UUID attemptId);

    /** Inserts or replaces the answer to one question (re-answer upsert; the database refuses it after submit). */
    void upsertAnswer(UUID attemptId, UUID questionVersionId, UUID selectedOptionId, Instant answeredAt);

    /** {@code STARTED -> SUBMITTED}. */
    void markSubmitted(UUID attemptId, Instant submittedAt);

    /** Inserts the immutable SPRING_ATTEMPT result and its sections. */
    void insertResult(ResultRow result, List<SectionTally> sections);

    /** The stored result of a submitted attempt, or empty. */
    Optional<StoredResult> findResult(UUID attemptId);

    /** Appends one envelope to the context's own outbox. */
    void appendOutbox(OutboxEnvelope envelope);
  }

  /** The {@code assessment_result} columns of one SPRING_ATTEMPT row. */
  public record ResultRow(
      UUID resultId,
      UUID attemptId,
      UUID userId,
      UUID preparationId,
      UUID examVersionId,
      UUID scoringPolicyId,
      LocalDate resultDate,
      String name,
      int totalQuestions) {

    public ResultRow {
      Objects.requireNonNull(resultId, "resultId");
      Objects.requireNonNull(attemptId, "attemptId");
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(preparationId, "preparationId");
      Objects.requireNonNull(examVersionId, "examVersionId");
      Objects.requireNonNull(scoringPolicyId, "scoringPolicyId");
      Objects.requireNonNull(resultDate, "resultDate");
      Objects.requireNonNull(name, "name");
      if (totalQuestions < 1) throw new IllegalArgumentException("totalQuestions must be >= 1");
    }
  }

  /** A stored SPRING_ATTEMPT result read back: its id and its sections in ordinal section order. */
  public record StoredResult(UUID resultId, UUID attemptId, List<SectionTally> sections) {

    public StoredResult {
      Objects.requireNonNull(resultId, "resultId");
      Objects.requireNonNull(attemptId, "attemptId");
      sections = List.copyOf(sections);
    }
  }
}
