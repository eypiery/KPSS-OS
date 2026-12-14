package dev.kpssos.platform.planner.port;

import java.util.UUID;

/**
 * The Planner side of {@code planner.get-planner-baseline} v1 (WAVE8_EXECUTION_BRIEF §2 T3 / T6): one page of learners,
 * their {@code program_days} / {@code tasks} rows and their two stream positions, all read by planner-api in one {@code
 * REPEATABLE READ READ ONLY} transaction. Implemented in the composition root (W8-H {@code HttpPlannerBaselineClient},
 * caller id {@code platform-planner}); tests use fakes. Read-only: the port never writes legacy state.
 *
 * <p>Fail closed: a transport, authorization or contract failure is an exception, never an empty page.
 */
public interface PlannerBaselinePort {

  /**
   * Fetches one page.
   *
   * @param afterUserId the keyset cursor ({@code null} = from the first learner)
   * @param limit learners per page, 1..10
   * @return the page; {@link PlannerBaselinePage#nextAfterUserId()} is {@code null} on the last page
   */
  PlannerBaselinePage fetchPage(UUID afterUserId, int limit);
}
