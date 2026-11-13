package dev.kpssos.platform.questionbank.delivery;

import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Learner-facing delivery of Question Bank artifacts: reads ONLY derived artifacts through {@link
 * LearnerQuestionArtifactSource} (lead decision W2-6 — never the secret repository, never a draft revision) and runs every
 * serialized artifact through the {@link LearnerSafety} key ban before handing it out (defence in depth behind the closed
 * contract types). No HTTP route exists in Wave 5; this is the in-process seam a later transport binds.
 */
public final class LearnerQuestionDelivery {

  private final LearnerQuestionArtifactSource source;

  public LearnerQuestionDelivery(LearnerQuestionArtifactSource source) {
    this.source = Objects.requireNonNull(source, "source");
  }

  /** The learner artifact JSON (contract {@code LearnerQuestionArtifact}) of a published version, if it exists. */
  public Optional<Map<String, Object>> learnerArtifactJson(UUID questionVersionId) {
    return source.learnerArtifact(questionVersionId).map(a -> LearnerSafety.requireLearnerSafe(a.toJson()));
  }

  /** The attempt snapshot JSON (contract {@code AttemptServingQuestionSnapshot}) of a published version, if it exists. */
  public Optional<Map<String, Object>> attemptSnapshotJson(UUID questionVersionId) {
    return source.attemptSnapshot(questionVersionId).map(a -> LearnerSafety.requireLearnerSafe(a.toJson()));
  }
}
