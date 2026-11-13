package dev.kpssos.platform.questionbank.derivation;

import java.util.Optional;
import java.util.UUID;

/** Reads the learner-safe {@code question_version} row (runtime role {@code kpss_question_bank_app}). */
public interface PublishedQuestionVersionReader {

  Optional<LearnerSafeQuestionVersion> find(UUID questionVersionId);
}
