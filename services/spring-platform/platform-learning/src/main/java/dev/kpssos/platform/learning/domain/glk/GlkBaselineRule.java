package dev.kpssos.platform.learning.domain.glk;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * W7-D1 — a versioned, pluggable GLK baseline rule (WAVE7_EXECUTION_BRIEF §2 T11): legacy topic-level mastery → {@code
 * global_learner_knowledge} rows with their contributors. The default is {@link GlkBaselineRuleV1} ({@code
 * glk-baseline-v1}, D-W7-10). A later domain-owner choice is a NEW implementation with a new rule id, never an edit.
 */
public interface GlkBaselineRule {

  /** The rule id written to every row ({@code rule_id}). */
  String ruleId();

  /**
   * Applies the rule to one learner. Pure and deterministic; independent of every input order.
   *
   * @param fanIn the effective mapping's whole per-concept fan-in ({@code ConceptResolutionPort.conceptFanIn}, T3)
   * @param topics the learner's legacy {@code user_topic_progress} rows with their resolutions
   */
  GlkBaselineResult apply(
      UUID mappingId, UUID curriculumVersionId, Map<UUID, ? extends Collection<UUID>> fanIn, List<GlkTopicInput> topics);
}
