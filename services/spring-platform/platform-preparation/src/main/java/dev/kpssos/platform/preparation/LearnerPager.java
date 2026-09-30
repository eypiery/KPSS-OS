package dev.kpssos.platform.preparation;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Enforces the {@link LegacyLearnerSource} paging contract in one place, for both the migration
 * and the reconciliation, so neither can silently trust a misbehaving source.
 *
 * <p>Back-to-back repeats of a learner are dropped and counted (idempotent); a descending entry, an
 * oversized page, or a non-empty page that makes no forward progress past the cursor fails closed
 * (the last one would otherwise loop forever).
 */
final class LearnerPager {

  private LearnerPager() {}

  /** @param exhausted true iff the source returned an empty page */
  record Page(List<ConfirmedLearner> learners, int duplicatesSkipped, boolean exhausted) {}

  static Page next(LegacyLearnerSource source, UUID cursor, int limit) {
    List<ConfirmedLearner> page = source.page(cursor, limit);
    if (page == null) throw new LegacyLearnerSourceContractException("the source returned a null page");
    if (page.isEmpty()) return new Page(List.of(), 0, true);
    if (page.size() > limit) {
      throw new LegacyLearnerSourceContractException("the source returned " + page.size() + " learners for a limit of " + limit);
    }

    List<ConfirmedLearner> unique = new ArrayList<>(page.size());
    int duplicates = 0;
    UUID previous = cursor;
    for (ConfirmedLearner learner : page) {
      if (previous != null) {
        int order = LearnerOrdering.compare(learner.userId(), previous);
        if (order < 0) {
          throw new LegacyLearnerSourceContractException("the source returned learners out of ascending order");
        }
        if (order == 0) {
          duplicates++;
          continue;
        }
      }
      unique.add(learner);
      previous = learner.userId();
    }
    if (unique.isEmpty()) {
      throw new LegacyLearnerSourceContractException("the source made no forward progress past the cursor");
    }
    return new Page(List.copyOf(unique), duplicates, false);
  }
}
