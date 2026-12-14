package dev.kpssos.platform.planner.port;

import java.util.UUID;

/**
 * Resolves a raw legacy task topic key at the learner's attributed curriculum pin (WAVE8_EXECUTION_BRIEF §2 T9: the C12
 * chain). Implemented in the composition root (W8-H {@code CurriculumTopicResolutionAdapter}) over W7-H's committed
 * {@code LearningMapAssembly.legacyTopicReferenceResolver} (read-only). Any failure other than a typed unresolved outcome
 * propagates (fail closed).
 */
public interface PlannerTopicResolutionPort {

  /**
   * Resolves one task's topic key.
   *
   * @param curriculumVersionId the attributed curriculum pin (never null: there is no implicit version)
   * @param subjectKey the task's raw {@code subject_key}, or {@code null}
   * @param topicKey the task's raw {@code topic_key} (non-null; a task without a topic key is never resolved)
   * @return the typed outcome; never {@code null}
   */
  PlannerTopicResolution resolve(UUID curriculumVersionId, String subjectKey, String topicKey);
}
