package dev.kpssos.platform.assessment.application;

import dev.kpssos.platform.assessment.domain.attempt.Attempt;
import dev.kpssos.platform.assessment.domain.attempt.AttemptStatus;
import dev.kpssos.platform.assessment.domain.grading.QuestionOutcome;
import dev.kpssos.platform.assessment.domain.grading.SectionTally;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * The attempt engine's value types (W9-E). Server-side records: W9-C's learner views ({@code LearnerAttemptView},
 * {@code LearnerResultView}) are mapped from {@link AttemptView} and {@link AttemptResult} by the transport (W9-P), and
 * neither type ever holds a key, a rubric or a rationale (T10, D-W9-8).
 */
public final class AttemptModel {

  private AttemptModel() {}

  /**
   * One Assessment-owned pinned question as the attempt engine reads it ({@code pinned_question}, app role): its
   * subject wire value, its content hash, the snapshot's contract JSON text and the snapshot's option ids in stored
   * order. Learner-safe: no correctness information.
   */
  public record PinnedQuestion(UUID questionVersionId, String contentHash, String subject, String snapshotJson, List<UUID> optionIds) {

    public PinnedQuestion {
      Objects.requireNonNull(questionVersionId, "questionVersionId");
      Objects.requireNonNull(contentHash, "contentHash");
      Objects.requireNonNull(subject, "subject");
      Objects.requireNonNull(snapshotJson, "snapshotJson");
      optionIds = List.copyOf(optionIds);
    }

    /** Never prints the snapshot. */
    @Override
    public String toString() {
      return "PinnedQuestion[" + questionVersionId + "]";
    }
  }

  /** One immutable grading key ({@code grading_key}, grader role only). */
  public record GradingKey(UUID questionVersionId, String contentHash, UUID correctOptionId) {

    public GradingKey {
      Objects.requireNonNull(questionVersionId, "questionVersionId");
      Objects.requireNonNull(contentHash, "contentHash");
      Objects.requireNonNull(correctOptionId, "correctOptionId");
    }

    /** Never prints the key. */
    @Override
    public String toString() {
      return "GradingKey[" + questionVersionId + "]";
    }
  }

  /**
   * A persisted attempt: W9-D's {@link Attempt} (position = list index + 1) plus the content hash each question was
   * pinned with when the attempt started ({@code attempt_question.content_hash}).
   */
  public record StoredAttempt(Attempt attempt, Map<UUID, String> contentHashes) {

    public StoredAttempt {
      Objects.requireNonNull(attempt, "attempt");
      contentHashes = Map.copyOf(contentHashes);
      if (!contentHashes.keySet().equals(new java.util.HashSet<>(attempt.questionVersionIds()))) {
        throw new IllegalArgumentException("every attempt question carries exactly one content hash");
      }
    }
  }

  /** One question of the learner view: its 1-based position and the pinned snapshot's contract JSON text. */
  public record ViewQuestion(int position, UUID questionVersionId, String snapshotJson) {

    public ViewQuestion {
      if (position < 1) throw new IllegalArgumentException("position must be >= 1");
      Objects.requireNonNull(questionVersionId, "questionVersionId");
      Objects.requireNonNull(snapshotJson, "snapshotJson");
    }

    /** Never prints the snapshot. */
    @Override
    public String toString() {
      return "ViewQuestion[" + position + ", " + questionVersionId + "]";
    }
  }

  /** One answer of the learner view: the selected option, or {@code null} for blank. */
  public record ViewAnswer(UUID questionVersionId, UUID selectedOptionId) {

    public ViewAnswer {
      Objects.requireNonNull(questionVersionId, "questionVersionId");
    }
  }

  /** What a learner may see of their own attempt (W9-C {@code LearnerAttemptView} source). No key, ever. */
  public record AttemptView(UUID attemptId, AttemptStatus status, List<ViewQuestion> questions, List<ViewAnswer> answers) {

    public AttemptView {
      Objects.requireNonNull(attemptId, "attemptId");
      Objects.requireNonNull(status, "status");
      questions = List.copyOf(questions);
      answers = List.copyOf(answers);
    }
  }

  /**
   * The graded result of one submitted attempt ({@code assessment_result} origin {@code SPRING_ATTEMPT} plus its
   * sections). {@code questions} are the per-question outcomes in position order (the completed event's payload); they
   * are server-side only and never part of the learner result view.
   */
  public record AttemptResult(UUID resultId, UUID attemptId, Instant submittedAt, List<SectionTally> sections, List<QuestionOutcome> questions) {

    public AttemptResult {
      Objects.requireNonNull(resultId, "resultId");
      Objects.requireNonNull(attemptId, "attemptId");
      Objects.requireNonNull(submittedAt, "submittedAt");
      sections = List.copyOf(sections);
      questions = List.copyOf(questions);
    }
  }
}
