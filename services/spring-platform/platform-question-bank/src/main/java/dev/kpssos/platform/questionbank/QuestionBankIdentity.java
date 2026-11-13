package dev.kpssos.platform.questionbank;

import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.UUID;

/**
 * Deterministic identity for the Question Bank (MIGRATION_ROADMAP §M15.3 deterministic-ID
 * discipline, mirrored from {@code ExamCatalogIdentity}). A name-based UUID ({@link
 * UUID#nameUUIDFromBytes(byte[])}, RFC 4122 §4.3) over a stable ASCII path under the fixed namespace
 * {@value #NAMESPACE}:
 *
 * <ul>
 *   <li>{@code question-version:<questionId>:<publishSequence>} — the same question and sequence give
 *       the same QuestionVersion id on every run and machine, so a replayed publish can never mint a
 *       second identity;
 *   <li>{@code question-option:<questionVersionId>:<position>} — option ids depend ONLY on the version
 *       and the option's position in the stored order, never on which option is correct;
 *   <li>{@code legacy-item:<legacyId>} — the question id of a {@code MIGRATION_BASELINE} item imported
 *       from {@code @kpss/study-content} (W5-N); the legacy id is carried verbatim, never renamed.
 * </ul>
 *
 * <p>UUIDs render through {@link UUID#toString()} (lowercase hex, locale-independent). This is a
 * Question-Bank-local convention — it does not invent a platform-wide ID scheme.
 */
public final class QuestionBankIdentity {

  public static final String NAMESPACE = "kpss-os:question-bank:v1";

  private QuestionBankIdentity() {}

  /** The QuestionVersion id of {@code questionId}'s {@code publishSequence}-th publication (1-based). */
  public static UUID questionVersionId(UUID questionId, int publishSequence) {
    Objects.requireNonNull(questionId, "questionId");
    if (publishSequence < 1) {
      throw new IllegalArgumentException("publishSequence must be >= 1");
    }
    return deterministic(NAMESPACE + ":question-version:" + questionId + ":" + publishSequence);
  }

  /** The id of the option at 0-based {@code position} of a QuestionVersion's stored option order. */
  public static UUID optionId(UUID questionVersionId, int position) {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    if (position < 0) {
      throw new IllegalArgumentException("position must be >= 0");
    }
    return deterministic(NAMESPACE + ":question-option:" + questionVersionId + ":" + position);
  }

  /** The question id of a legacy {@code @kpss/study-content} item (W5-N baseline). */
  public static UUID legacyItemQuestionId(String legacyId) {
    if (legacyId == null || legacyId.isBlank()) {
      throw new IllegalArgumentException("legacyId must not be blank");
    }
    return deterministic(NAMESPACE + ":legacy-item:" + legacyId);
  }

  private static UUID deterministic(String name) {
    return UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8));
  }
}
