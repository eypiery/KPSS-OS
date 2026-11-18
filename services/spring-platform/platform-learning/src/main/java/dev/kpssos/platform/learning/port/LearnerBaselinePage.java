package dev.kpssos.platform.learning.port;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * One page of {@code progress.get-learning-baseline} v1 (WAVE7_EXECUTION_BRIEF §2 T6, §4 W7-C): learners in ascending
 * {@code user_id} order (the PostgreSQL uuid order, which equals the order of the canonical lowercase text form), each
 * with its five datasets and its stream watermark, all read in one {@code REPEATABLE READ READ ONLY} transaction.
 *
 * @param learners the page's learners, strictly ascending by user id, at most 20
 * @param nextAfterUserId the keyset cursor for the next page, or {@code null} when this is the last page
 */
public record LearnerBaselinePage(List<LearnerBaseline> learners, UUID nextAfterUserId) {

  /** The contract's page-size ceiling ({@code limit} 1..20). */
  public static final int MAX_LEARNERS = 20;

  public LearnerBaselinePage {
    learners = List.copyOf(Objects.requireNonNull(learners, "learners"));
    if (learners.size() > MAX_LEARNERS) {
      throw new IllegalArgumentException("a baseline page holds at most " + MAX_LEARNERS + " learners");
    }
    String previous = null;
    for (LearnerBaseline learner : learners) {
      String current = learner.userId().toString();
      if (previous != null && previous.compareTo(current) >= 0) {
        throw new IllegalArgumentException("baseline learners must be strictly ascending by user id");
      }
      previous = current;
    }
  }

  /** True iff another page follows. */
  public boolean hasNext() {
    return nextAfterUserId != null;
  }
}
