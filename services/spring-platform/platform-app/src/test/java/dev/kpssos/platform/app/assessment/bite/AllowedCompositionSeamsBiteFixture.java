package dev.kpssos.platform.app.assessment.bite;

import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.curriculum.CurriculumRegistryRepository;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicy;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyQuery;
import dev.kpssos.platform.preparation.BaselineTarget;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery;
import java.util.UUID;

/**
 * W9-A test-only control fixture (never main code): an {@code app.assessment} class that names ONLY the T12 seams every
 * Assessment composition class may use — including {@code ExamScoringPolicyQuery.find(...).policy()}, which reaches the
 * nested {@code ExamScoringPolicyQuery$Result} — so the rule must not report it.
 */
final class AllowedCompositionSeamsBiteFixture {

  private MigratedBaselinePreparationQuery baseline;
  private MaterializationEligibilityQuery eligibility;
  private CurriculumRegistryRepository curriculum;

  private AllowedCompositionSeamsBiteFixture() {}

  static ExamScoringPolicy policy(ExamScoringPolicyQuery query, UUID examVersionId) {
    return query.find(examVersionId).orElseThrow().policy();
  }

  static UUID preparationOf(UUID userId) {
    return BaselineTarget.KPSS_V1.baselinePreparationId(userId);
  }
}
