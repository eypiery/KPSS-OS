package dev.kpssos.platform.questionbank.derivation;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import java.util.Objects;
import java.util.UUID;

/**
 * One {@code question_bank.question_version_secret} row — SECRET PLANE (decision T6): the correct option id, the rubric
 * and the unreleased (post-answer / never-released) rationale. Only {@code questionbank.derivation} may hold one; the
 * ArchUnit rules bar every other package (delivery included) from this type.
 */
public record QuestionVersionSecretRecord(UUID questionVersionId, UUID correctOptionId, ObjectNode rubric, String unreleasedRationale) {

  public QuestionVersionSecretRecord {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    Objects.requireNonNull(correctOptionId, "correctOptionId");
    rubric = rubric == null ? null : rubric.deepCopy();
  }

  @Override
  public ObjectNode rubric() {
    return rubric == null ? null : rubric.deepCopy();
  }

  /** The secret row a W5-L publish writes for {@code v}. */
  public static QuestionVersionSecretRecord of(PublishedQuestionVersion v) {
    return new QuestionVersionSecretRecord(v.questionVersionId(), v.correctOptionId(), v.rubric(), v.unreleasedRationale());
  }

  /** Never prints the answer key, the rubric or the rationale. */
  @Override
  public String toString() {
    return "QuestionVersionSecretRecord[" + questionVersionId + "]";
  }
}
