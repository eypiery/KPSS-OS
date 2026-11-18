package dev.kpssos.platform.learning.domain.glk;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * W7-D1 — one {@code global_learner_knowledge} row derived by a GLK baseline rule, with its contributor list
 * (WAVE7_EXECUTION_BRIEF §2 T2 item 3). The key {@code (user_id, concept_id)} carries no {@code preparation_id} (T8); the
 * user id belongs to the caller. {@code derivation_id} and {@code migrated_at} are assigned by the writer ({@code
 * GlkStore}), not by the rule.
 *
 * @param contributors one entry per fan-in topic with a legacy row, sorted by {@code legacyTopicKey}
 */
public record GlkBaselineRow(
    UUID conceptId,
    int masteryScore,
    String origin,
    String provenance,
    String confidence,
    String ruleId,
    UUID mappingId,
    UUID curriculumVersionId,
    List<GlkContributor> contributors) {

  public GlkBaselineRow {
    Objects.requireNonNull(conceptId, "conceptId");
    Objects.requireNonNull(origin, "origin");
    Objects.requireNonNull(provenance, "provenance");
    Objects.requireNonNull(confidence, "confidence");
    Objects.requireNonNull(ruleId, "ruleId");
    Objects.requireNonNull(mappingId, "mappingId");
    Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
    Objects.requireNonNull(contributors, "contributors");
    if (contributors.isEmpty()) throw new IllegalArgumentException("a GLK row has at least one contributor");
    contributors = List.copyOf(contributors);
  }
}
