package dev.kpssos.platform.assessment.backfill;

import java.util.UUID;

/**
 * The read side of the historical backfill: one keyset page of the exams-api baseline query (WAVE9_EXECUTION_BRIEF §2 T8,
 * §4 W9-B / W9-C). The real implementation is the composition-root HTTP client ({@code app.assessment.backfill}); this
 * module never reaches exams-api itself.
 *
 * <p>Fail closed: an unreachable source or an answer that breaks the contract throws; never an empty page on failure.
 */
public interface HistoricalBaselineSource {

  /**
   * @param afterUserId the keyset cursor ({@code null} = from the first user)
   * @param limit 1..{@link HistoricalBaselinePage#MAX_USERS}
   */
  HistoricalBaselinePage fetchPage(UUID afterUserId, int limit);
}
