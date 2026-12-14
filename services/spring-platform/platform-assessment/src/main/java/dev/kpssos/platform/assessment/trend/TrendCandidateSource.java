package dev.kpssos.platform.assessment.trend;

import dev.kpssos.platform.assessment.domain.trend.TrendCandidate;
import java.util.List;
import java.util.UUID;

/**
 * Port reading stored historical results as {@link TrendCandidate}s for {@link TrendInputProjection} (W9-R).
 * Implemented over JDBC in {@link JdbcTrendCandidateSource}; tests may pass an in-memory source.
 */
@FunctionalInterface
public interface TrendCandidateSource {

  /** All stored historical subject-result candidates of {@code userId}. */
  List<TrendCandidate> candidatesOf(UUID userId);
}
