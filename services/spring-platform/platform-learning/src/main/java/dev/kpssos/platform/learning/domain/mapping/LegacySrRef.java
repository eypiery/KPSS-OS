package dev.kpssos.platform.learning.domain.mapping;

import java.util.Objects;
import java.util.UUID;

/**
 * W7-D2 — the topic-routing columns of one legacy {@code sr_items} row (raw values): what the re-key planner needs to
 * file the item. {@code LegacySrItem.topicRef()} produces it from the full canonical mirror row.
 */
public record LegacySrRef(UUID userId, String reviewItemId, String refType, String topicId, String wrongAnswerId) {

  public LegacySrRef {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(reviewItemId, "reviewItemId");
    Objects.requireNonNull(refType, "refType");
  }
}
