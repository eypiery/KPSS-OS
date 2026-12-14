package dev.kpssos.platform.assessment.domain.trend;

import java.math.BigDecimal;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * The trend input of one subject (W9-D), the shape of the legacy {@code getCronTrendInputs} row: the last three nets in
 * chronological order (oldest first) and the id of the newest exam.
 */
public record SubjectTrend(String subjectId, List<BigDecimal> lastThreeNetsChronological, UUID latestExamId) {

  public SubjectTrend {
    Objects.requireNonNull(subjectId, "subjectId");
    Objects.requireNonNull(latestExamId, "latestExamId");
    lastThreeNetsChronological = List.copyOf(Objects.requireNonNull(lastThreeNetsChronological, "lastThreeNetsChronological"));
    if (lastThreeNetsChronological.size() != 3) {
      throw new IllegalArgumentException("a trend input holds exactly three nets");
    }
  }
}
