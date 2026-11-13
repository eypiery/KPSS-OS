package dev.kpssos.platform.app.questionbank;

import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDerivationException;
import dev.kpssos.platform.questionbank.derivation.QuestionVersionSecretReader;
import dev.kpssos.platform.questionbank.derivation.QuestionVersionSecretRecord;
import java.util.Optional;
import java.util.UUID;

/**
 * The FAIL-CLOSED answer-key reader handed to {@code QuestionArtifactDeriver} when the optional secure DataSource
 * ({@code kpss.platform.questionbank.secure-datasource.*}, decision T6) is not configured, which is the default. It
 * reads nothing and opens no connection: asking it for an answer key is refused, so {@code derive(...)} (the secure
 * grading artifact) fails closed, while the learner-safe artifacts, built from the runtime {@code question_version} row
 * only, stay available. Learner delivery therefore never requires the answer-key identity in the process.
 */
public final class UnconfiguredSecureAnswerKeyReader implements QuestionVersionSecretReader {

  /** The refusal message (never carries question content or a key). */
  public static final String NOT_CONFIGURED = "the secure answer-key reader is not configured in this process (decision T6)";

  @Override
  public Optional<QuestionVersionSecretRecord> find(UUID questionVersionId) {
    throw new QuestionArtifactDerivationException(NOT_CONFIGURED);
  }
}
