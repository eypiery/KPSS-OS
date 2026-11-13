package dev.kpssos.platform.questionbank.derivation;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * SECURE PLANE ONLY (contract {@code question-delivery.v1.json#SecureGradingArtifact}): the answer key, the rubric and
 * both rationales of one QuestionVersion, pinned by its content hash. Server-only, never public, never sent to a browser;
 * it lives in {@code questionbank.derivation} so learner delivery code cannot even name it ({@code
 * QuestionBankArchTest.delivery_never_depends_on_derivation}).
 */
public record SecureGradingArtifact(
    UUID questionVersionId,
    String contentHash,
    RationaleReleasePolicy rationaleReleasePolicy,
    UUID correctOptionId,
    ObjectNode rubric,
    String releasedRationale,
    String unreleasedRationale) {

  public SecureGradingArtifact {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    Objects.requireNonNull(contentHash, "contentHash");
    Objects.requireNonNull(rationaleReleasePolicy, "rationaleReleasePolicy");
    Objects.requireNonNull(correctOptionId, "correctOptionId");
    rubric = rubric == null ? null : rubric.deepCopy();
  }

  @Override
  public ObjectNode rubric() {
    return rubric == null ? null : rubric.deepCopy();
  }

  /** The contract JSON object, members in the contract order. */
  public Map<String, Object> toJson() {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("questionVersionId", questionVersionId.toString());
    m.put("contentHash", contentHash);
    m.put("rationaleReleasePolicy", rationaleReleasePolicy.wire());
    m.put("answerKey", Map.of("correctOptionId", correctOptionId.toString()));
    m.put("rubric", rubric == null ? null : rubric.deepCopy());
    m.put("releasedRationale", releasedRationale);
    m.put("unreleasedRationale", unreleasedRationale);
    return m;
  }

  /** Never prints the answer key, the rubric or the rationales. */
  @Override
  public String toString() {
    return "SecureGradingArtifact[" + questionVersionId + "]";
  }
}
