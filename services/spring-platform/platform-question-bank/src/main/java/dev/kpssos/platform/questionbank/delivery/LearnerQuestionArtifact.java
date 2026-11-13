package dev.kpssos.platform.questionbank.delivery;

import dev.kpssos.platform.questionbank.domain.Difficulty;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * The LEARNER-FACING view of one QuestionVersion (contract {@code question-delivery.v1.json#LearnerQuestionArtifact},
 * CLOSED at every level). It has no field that could hold the answer key, a correctness marker, the rubric or an
 * unreleased rationale: {@link #releasedRationale()} is set only under the ALWAYS release policy (decision T7).
 *
 * <p>Built only by the Question Bank deriver ({@code questionbank.derivation}); delivery code reads it, never the
 * secret plane (decision T6, lead decision W2-6).
 */
public record LearnerQuestionArtifact(
    UUID questionVersionId,
    QuestionSubject subject,
    String stem,
    List<DeliveryOption> options,
    Difficulty difficulty,
    List<UUID> conceptIds,
    String releasedRationale) {

  public LearnerQuestionArtifact {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    Objects.requireNonNull(subject, "subject");
    if (stem == null || stem.isEmpty()) throw new IllegalArgumentException("stem must be non-empty");
    options = List.copyOf(options);
    conceptIds = List.copyOf(conceptIds);
  }

  /** The contract JSON object, members in the contract order. */
  public Map<String, Object> toJson() {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("questionVersionId", questionVersionId.toString());
    m.put("subject", subject.wire());
    m.put("stem", stem);
    m.put("options", optionsJson(options));
    m.put("difficulty", difficulty == null ? null : difficulty.wire());
    m.put("conceptIds", conceptIds.stream().map(UUID::toString).toList());
    m.put("releasedRationale", releasedRationale);
    return m;
  }

  static List<Map<String, Object>> optionsJson(List<DeliveryOption> options) {
    List<Map<String, Object>> list = new ArrayList<>();
    for (DeliveryOption o : options) {
      Map<String, Object> e = new LinkedHashMap<>();
      e.put("id", o.id().toString());
      e.put("text", o.text());
      list.add(e);
    }
    return list;
  }

  /** Never prints question content. */
  @Override
  public String toString() {
    return "LearnerQuestionArtifact[" + questionVersionId + ", options=" + options.size() + "]";
  }
}
