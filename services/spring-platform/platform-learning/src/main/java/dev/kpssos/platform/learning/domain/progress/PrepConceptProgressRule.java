package dev.kpssos.platform.learning.domain.progress;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * W7-D1 — a versioned, pluggable concept-level Preparation progress rule (WAVE7_EXECUTION_BRIEF §2 T11): the
 * learner's topic-level completion set + the mapping's whole fan-in → {@code preparation_concept_progress} rows. The
 * default is {@link PrepConceptProgressRuleV1} ({@code prep-concept-progress-v1}, D-W7-29). A later domain-owner choice
 * is a NEW implementation with a new rule id, never an edit.
 */
public interface PrepConceptProgressRule {

  /** The rule id written to every row ({@code rule_id}). */
  String ruleId();

  /**
   * Applies the rule to one learner and Preparation. Pure and deterministic; independent of every input order.
   *
   * @param fanIn the effective mapping's whole per-concept fan-in ({@code ConceptResolutionPort.conceptFanIn}, T3)
   * @param topics the learner's topic-level completion rows (topics with a legacy row only)
   * @return rows sorted by concept id; a concept none of whose fan-in topics has a legacy row is absent
   */
  List<PrepConceptProgressRow> apply(
      UUID mappingId, Map<UUID, ? extends Collection<UUID>> fanIn, List<PrepTopicCompletion> topics);
}
