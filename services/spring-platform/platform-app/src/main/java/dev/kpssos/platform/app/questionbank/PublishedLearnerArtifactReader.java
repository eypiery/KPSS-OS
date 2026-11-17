package dev.kpssos.platform.app.questionbank;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionArtifact;
import dev.kpssos.platform.questionbank.delivery.LearnerSafety;
import dev.kpssos.platform.questionbank.derivation.LearnerSafeQuestionVersion;
import dev.kpssos.platform.questionbank.derivation.PublishedQuestionVersionReader;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDerivationException;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * The owner side of {@code questionBank.getLearnerQuestionArtifact} v1 (WAVE6_EXECUTION_BRIEF §4 W6-T; contract {@code
 * contracts/schema/queries/question-bank.get-learner-question-artifact.v1.json}), built in the APPLICATION layer: the
 * fields the contract needs ({@code questionId}, {@code publishSequence}, {@code rationaleReleasePolicy}, {@code
 * contentHash}) exist only on {@code derivation.LearnerSafeQuestionVersion}, and {@code QuestionBankArchTest} forbids the
 * module's {@code delivery} package from depending on {@code derivation}, so no {@code platform-question-bank} file
 * changes.
 *
 * <p>It reads ONLY the learner-safe {@code question_version} row, through the module's existing {@link
 * PublishedQuestionVersionReader} (bean {@code questionBankPublishedQuestionVersionReader}, runtime pool), and derives the
 * artifact with the STATIC {@link QuestionArtifactDeriver#learner(LearnerSafeQuestionVersion)}, which verifies the row
 * first (its stored content must still hash to its {@code content_hash}). It never touches the deriver instance, the
 * answer-key reader, the secret record or the secure DataSource, so it keeps working with the secure plane unconfigured
 * or down.
 *
 * <p>The answer is {@code {questionVersionId, questionId, publishSequence, rationaleReleasePolicy, contentHash,
 * artifact}} in the contract member order, passed through {@link LearnerSafety#requireLearnerSafe} on the way out.
 */
public final class PublishedLearnerArtifactReader {

  /** The stable code of a stored row that fails its own verification (fail closed; answered as a generic 500). */
  public static final String REFUSED_CODE = "LEARNER_ARTIFACT_REFUSED";

  private final PublishedQuestionVersionReader versions;

  public PublishedLearnerArtifactReader(PublishedQuestionVersionReader versions) {
    this.versions = Objects.requireNonNull(versions, "versions");
  }

  /**
   * The contract response for one published QuestionVersion, or empty when no such version exists.
   *
   * @throws PlatformException ({@link ErrorCategory#INTERNAL}, code {@value #REFUSED_CODE}) when the stored row does not
   *     verify — never served
   */
  public Optional<Map<String, Object>> find(UUID questionVersionId) {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    return versions.find(questionVersionId).map(PublishedLearnerArtifactReader::toResponse);
  }

  private static Map<String, Object> toResponse(LearnerSafeQuestionVersion row) {
    LearnerQuestionArtifact artifact;
    try {
      artifact = QuestionArtifactDeriver.learner(row);
    } catch (QuestionArtifactDerivationException | IllegalArgumentException refused) {
      throw new PlatformException(
          ErrorCategory.INTERNAL, REFUSED_CODE, "a stored question version failed its own verification", Map.of(), refused);
    }
    if (!artifact.questionVersionId().equals(row.questionVersionId())) {
      throw new PlatformException(ErrorCategory.INTERNAL, REFUSED_CODE, "a learner artifact names another question version", Map.of(), null);
    }
    Map<String, Object> response = new LinkedHashMap<>();
    response.put("questionVersionId", row.questionVersionId().toString());
    response.put("questionId", row.questionId().toString());
    response.put("publishSequence", row.publishSequence());
    response.put("rationaleReleasePolicy", row.rationaleReleasePolicy().wire());
    response.put("contentHash", row.contentHash());
    response.put("artifact", artifact.toJson());
    return LearnerSafety.requireLearnerSafe(response);
  }
}
