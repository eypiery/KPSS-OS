package dev.kpssos.platform.examcatalog.scoring;

import java.util.Optional;
import java.util.UUID;

/**
 * The scoring-policy persistence port (W9-K). Every implementation owns {@code exam_catalog.exam_scoring_policy}
 * exclusively; there is no update and no delete path (the table is insert-only and immutable, V022).
 */
public interface ExamScoringPolicyRepository {

  /** @return the registered policy of {@code examVersionId}, or empty if none is registered. */
  Optional<ExamScoringPolicy> findByExamVersionId(UUID examVersionId);

  /**
   * Inserts {@code policy} unless a policy for its exam version already exists.
   *
   * @return {@code true} if this call inserted the row, {@code false} if a row for the exam version already existed
   *     (the caller then reads it back and compares)
   */
  boolean insertIfAbsent(ExamScoringPolicy policy);
}
