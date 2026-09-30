package dev.kpssos.platform.preparation;

import java.util.Set;
import java.util.UUID;

/**
 * A "confirmed learner": a Supabase Auth {@code sub} for whom at least one legacy learner-state
 * dataset holds rows (see {@link LegacyLearnerStateDataset}). The non-empty evidence requirement
 * is an invariant of the type — a bare account can never be represented as a learner, so no
 * baseline Preparation can be built for one (§M13.4; no fabrication).
 *
 * <p>{@code userId} is the canonical JWT {@code sub}. It is never an email address and never a
 * client-supplied value.
 */
public record ConfirmedLearner(UUID userId, Set<LegacyLearnerStateDataset> stateEvidence) {

  private static final UUID NIL = new UUID(0L, 0L);

  public ConfirmedLearner {
    if (userId == null || NIL.equals(userId)) throw new IllegalArgumentException("userId is required");
    if (stateEvidence == null || stateEvidence.isEmpty()) {
      throw new IllegalArgumentException(
          "a confirmed learner requires learner-state evidence; an auth account alone is not a learner");
    }
    stateEvidence = Set.copyOf(stateEvidence);
  }
}
