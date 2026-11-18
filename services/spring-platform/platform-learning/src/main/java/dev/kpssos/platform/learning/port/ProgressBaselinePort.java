package dev.kpssos.platform.learning.port;

import java.util.UUID;

/**
 * The Learning side of {@code progress.get-learning-baseline} v1 (WAVE7_EXECUTION_BRIEF §2 T6): one page of learners,
 * their five legacy datasets and their stream watermarks, all read by progress-api in one {@code REPEATABLE READ READ
 * ONLY} transaction. Implemented in the composition root (W7-H {@code HttpProgressBaselineClient}, caller id {@code
 * platform-learning}); tests use fakes. Read-only: the port never writes legacy state.
 *
 * <p>Fail closed: a transport, authorization or contract failure is an exception, never an empty page.
 */
public interface ProgressBaselinePort {

  /**
   * Fetches one page.
   *
   * @param afterUserId the keyset cursor ({@code null} = from the first learner)
   * @param limit learners per page, 1..20
   * @return the page; {@link LearnerBaselinePage#nextAfterUserId()} is {@code null} on the last page
   */
  LearnerBaselinePage fetchPage(UUID afterUserId, int limit);
}
