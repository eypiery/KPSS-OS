package dev.kpssos.platform.questionbank.derivation;

import java.util.Optional;
import java.util.UUID;

/**
 * Reads the answer-key row ({@code question_version_secret}) — decision T6: implemented ONLY over the secure DataSource
 * ({@code kpss_question_bank_secure}, SELECT on that one table and nothing else). Only {@link QuestionArtifactDeriver}
 * uses it.
 */
public interface QuestionVersionSecretReader {

  Optional<QuestionVersionSecretRecord> find(UUID questionVersionId);
}
