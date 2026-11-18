package dev.kpssos.platform.learning.domain.glk;

import java.util.Objects;
import java.util.UUID;

/**
 * W7-D1 — one {@code glk_contributor} row of a GLK derivation (WAVE7_EXECUTION_BRIEF §2 T2 item 3; §M19 "record which
 * legacy topics contributed"): a fan-in topic of the concept for which the learner has a legacy row.
 *
 * @param computed true iff the topic's {@code mastery_calculated_at} is non-null (it entered the mean)
 * @param contributorMasteryScore the topic's score; {@code null} iff not computed
 * @param fanOut ≥ 1: the number of concepts the mapping maps the topic to (1 for 1:1 and N:1, n for 1:N)
 */
public record GlkContributor(
    String legacyTopicKey, UUID curriculumTopicId, boolean computed, Integer contributorMasteryScore, int fanOut) {

  public GlkContributor {
    Objects.requireNonNull(legacyTopicKey, "legacyTopicKey");
    Objects.requireNonNull(curriculumTopicId, "curriculumTopicId");
    if (computed != (contributorMasteryScore != null)) {
      throw new IllegalArgumentException("contributorMasteryScore must be null iff the contributor is not computed");
    }
    if (fanOut < 1) throw new IllegalArgumentException("fanOut must be >= 1");
  }
}
