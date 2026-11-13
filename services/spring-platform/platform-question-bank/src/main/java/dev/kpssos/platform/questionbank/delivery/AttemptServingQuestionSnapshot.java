package dev.kpssos.platform.questionbank.delivery;

import dev.kpssos.platform.questionbank.domain.Difficulty;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * The question as Assessment serves it inside an attempt (contract {@code
 * question-delivery.v1.json#AttemptServingQuestionSnapshot}, CLOSED at every level): the learner-safe content pinned by
 * its content hash plus the attempt metadata (question id, publish sequence, release policy). No answer-key, rubric or
 * correctness field exists here; grading reads the secure plane instead.
 */
public record AttemptServingQuestionSnapshot(
    UUID questionVersionId,
    UUID questionId,
    int publishSequence,
    String contentHash,
    QuestionSubject subject,
    String stem,
    List<DeliveryOption> options,
    Difficulty difficulty,
    List<UUID> conceptIds,
    RationaleReleasePolicy rationaleReleasePolicy) {

  public AttemptServingQuestionSnapshot {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    Objects.requireNonNull(questionId, "questionId");
    Objects.requireNonNull(contentHash, "contentHash");
    Objects.requireNonNull(subject, "subject");
    Objects.requireNonNull(rationaleReleasePolicy, "rationaleReleasePolicy");
    if (publishSequence < 1) throw new IllegalArgumentException("publishSequence must be >= 1");
    if (stem == null || stem.isEmpty()) throw new IllegalArgumentException("stem must be non-empty");
    options = List.copyOf(options);
    conceptIds = List.copyOf(conceptIds);
  }

  /** The contract JSON object, members in the contract order. */
  public Map<String, Object> toJson() {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("questionVersionId", questionVersionId.toString());
    m.put("questionId", questionId.toString());
    m.put("publishSequence", publishSequence);
    m.put("contentHash", contentHash);
    m.put("subject", subject.wire());
    m.put("stem", stem);
    m.put("options", LearnerQuestionArtifact.optionsJson(options));
    m.put("difficulty", difficulty == null ? null : difficulty.wire());
    m.put("conceptIds", conceptIds.stream().map(UUID::toString).toList());
    m.put("rationaleReleasePolicy", rationaleReleasePolicy.wire());
    return m;
  }

  /** Never prints question content. */
  @Override
  public String toString() {
    return "AttemptServingQuestionSnapshot[" + questionVersionId + ", sequence=" + publishSequence + "]";
  }
}
