package dev.kpssos.platform.learning.domain.glk;

import java.util.List;
import java.util.Objects;

/**
 * W7-D1 — the output of a GLK baseline rule for one learner.
 *
 * @param rows sorted by {@code conceptId} (lowercase UUID text)
 * @param unmapped sorted by {@code legacyTopicKey}
 */
public record GlkBaselineResult(List<GlkBaselineRow> rows, List<GlkUnmappedTopic> unmapped) {

  public GlkBaselineResult {
    rows = List.copyOf(Objects.requireNonNull(rows, "rows"));
    unmapped = List.copyOf(Objects.requireNonNull(unmapped, "unmapped"));
  }
}
