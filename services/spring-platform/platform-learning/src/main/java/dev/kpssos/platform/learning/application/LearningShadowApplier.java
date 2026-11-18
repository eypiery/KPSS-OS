package dev.kpssos.platform.learning.application;

/**
 * Applies ONE validated fact as one §C5 operation inside the caller's transaction (WAVE7_EXECUTION_BRIEF §4 W7-F). The
 * production implementation is {@link LearningOperationService}; consumer tests substitute a fake. An exception escaping
 * {@link #apply} is the consumer's {@code UNEXPECTED_FAILURE}; a typed refusal is an {@link ApplyOutcome.Rejected}.
 */
@FunctionalInterface
public interface LearningShadowApplier {

  /**
   * @param fact the validated fact (its sequence is exactly the learner's {@code applied_sequence + 1})
   * @param pass the consumer pass (per-pass caches: attribution per learner, the mapping fan-in)
   */
  ApplyOutcome apply(LearningFact fact, ApplyPass pass);
}
