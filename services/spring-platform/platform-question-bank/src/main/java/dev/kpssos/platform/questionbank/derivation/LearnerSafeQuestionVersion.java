package dev.kpssos.platform.questionbank.derivation;

import dev.kpssos.platform.questionbank.delivery.DeliveryOption;
import dev.kpssos.platform.questionbank.domain.Difficulty;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import dev.kpssos.platform.questionbank.domain.QuestionOrigin;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * One {@code question_bank.question_version} row joined with its question's subject — exactly the learner-safe plane the
 * runtime role may read (V017: the row has no slot for an answer key; {@code is_learner_option_list} refuses a
 * correctness marker in {@code options}).
 */
public record LearnerSafeQuestionVersion(
    UUID questionVersionId,
    UUID questionId,
    int publishSequence,
    QuestionOrigin origin,
    QuestionSubject subject,
    String stem,
    List<DeliveryOption> options,
    Difficulty difficulty,
    List<UUID> conceptIds,
    RationaleReleasePolicy rationaleReleasePolicy,
    String releasedRationale,
    String contentHash,
    Instant publishedAt) {

  public LearnerSafeQuestionVersion {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    Objects.requireNonNull(questionId, "questionId");
    Objects.requireNonNull(origin, "origin");
    Objects.requireNonNull(subject, "subject");
    Objects.requireNonNull(stem, "stem");
    Objects.requireNonNull(rationaleReleasePolicy, "rationaleReleasePolicy");
    Objects.requireNonNull(contentHash, "contentHash");
    Objects.requireNonNull(publishedAt, "publishedAt");
    options = List.copyOf(options);
    conceptIds = List.copyOf(conceptIds);
  }

  /** The learner-safe row a W5-L publish writes for {@code v} (what {@code question_version} then holds). */
  public static LearnerSafeQuestionVersion of(PublishedQuestionVersion v) {
    return new LearnerSafeQuestionVersion(
        v.questionVersionId(),
        v.questionId(),
        v.publishSequence(),
        v.origin(),
        v.subject(),
        v.stem(),
        v.options().stream().map(o -> new DeliveryOption(o.id(), o.text())).toList(),
        v.difficulty(),
        v.conceptIds(),
        v.rationaleReleasePolicy(),
        v.releasedRationale(),
        v.contentHash(),
        v.publishedAt());
  }

  /** Never prints question content. */
  @Override
  public String toString() {
    return "LearnerSafeQuestionVersion[" + questionVersionId + ", sequence=" + publishSequence + "]";
  }
}
