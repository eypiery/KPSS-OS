package dev.kpssos.platform.assessment.pinning;

import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The Assessment-owned copy of one published QuestionVersion, as the app-layer supplier maps it from the Question Bank
 * derivation (WAVE9_EXECUTION_BRIEF §2.1 T2 / T5): the attempt-serving snapshot (contract JSON text of {@code
 * AttemptServingQuestionSnapshot.toJson()}), its subject wire value, and — for {@code grading_key} only — the correct
 * option id. No rubric and no rationale exist here.
 *
 * <p>Assessment-owned types only: this module never names a {@code questionbank} class.
 */
public record PinnableQuestion(
    UUID questionVersionId,
    UUID questionId,
    int publishSequence,
    String contentHash,
    String subject,
    String snapshotJson,
    UUID correctOptionId) {

  private static final Pattern SHA256_HEX = Pattern.compile("^[0-9a-f]{64}$");

  public PinnableQuestion {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    Objects.requireNonNull(questionId, "questionId");
    Objects.requireNonNull(contentHash, "contentHash");
    Objects.requireNonNull(subject, "subject");
    Objects.requireNonNull(snapshotJson, "snapshotJson");
    Objects.requireNonNull(correctOptionId, "correctOptionId");
    if (publishSequence < 1) throw new IllegalArgumentException("publishSequence must be >= 1");
    if (!SHA256_HEX.matcher(contentHash).matches()) throw new IllegalArgumentException("contentHash must be 64 lowercase hex");
    if (subject.isBlank()) throw new IllegalArgumentException("subject must be non-blank");
    if (snapshotJson.isBlank()) throw new IllegalArgumentException("snapshotJson must be non-blank");
  }

  /** Never prints the snapshot or the answer key. */
  @Override
  public String toString() {
    return "PinnableQuestion[" + questionVersionId + ", sequence=" + publishSequence + "]";
  }
}
