package dev.kpssos.platform.planner.port;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * One page of {@code planner.get-planner-baseline} v1 (WAVE8_EXECUTION_BRIEF §2 T3 / T6): learners in ascending {@code
 * user_id} order (the PostgreSQL uuid order, which equals the order of the canonical lowercase text form), each read in
 * one {@code REPEATABLE READ READ ONLY} transaction per page.
 *
 * @param afterUserId the keyset cursor this page was requested with ({@code null} = the first page); every learner is
 *     strictly greater
 * @param learners the page's learners, strictly ascending by user id, at most {@value #MAX_LEARNERS}
 * @param nextAfterUserId the keyset cursor for the next page, or {@code null} when this is the last page
 */
public record PlannerBaselinePage(UUID afterUserId, List<LearnerPlannerBaseline> learners, UUID nextAfterUserId) {

  /** The contract's page-size ceiling ({@code limit} 1..10). */
  public static final int MAX_LEARNERS = 10;

  public PlannerBaselinePage {
    learners = List.copyOf(Objects.requireNonNull(learners, "learners"));
    if (learners.size() > MAX_LEARNERS) {
      throw new IllegalArgumentException("a baseline page holds at most " + MAX_LEARNERS + " learners");
    }
    String previous = afterUserId == null ? null : afterUserId.toString();
    for (LearnerPlannerBaseline learner : learners) {
      String current = learner.userId().toString();
      if (previous != null && previous.compareTo(current) >= 0) {
        throw new IllegalArgumentException("baseline learners must be strictly ascending by user id, after the cursor");
      }
      previous = current;
    }
    if (nextAfterUserId != null && (learners.isEmpty() || !nextAfterUserId.equals(learners.get(learners.size() - 1).userId()))) {
      throw new IllegalArgumentException("nextAfterUserId is the last learner's user id");
    }
  }

  /** True iff another page follows. */
  public boolean hasNext() {
    return nextAfterUserId != null;
  }
}
