package dev.kpssos.platform.learning.domain.sr;

import java.util.Comparator;
import java.util.Objects;
import java.util.UUID;

/**
 * W7-D2 — the key of one forgetting clock: {@code (userId, conceptId)} (WAVE7_EXECUTION_BRIEF §2 T2 item 4). It carries
 * no Preparation key by type (T8): a learner has one memory state per concept regardless of the Preparation.
 */
public record GlobalSrKey(UUID userId, UUID conceptId) {

  public static final Comparator<GlobalSrKey> ORDER =
      Comparator.comparing((GlobalSrKey k) -> k.userId().toString()).thenComparing(k -> k.conceptId().toString());

  public GlobalSrKey {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(conceptId, "conceptId");
  }
}
