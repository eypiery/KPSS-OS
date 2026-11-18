package dev.kpssos.platform.app.learning.bite;

import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.curriculum.TopicConceptMappingLookup;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery;

/**
 * W7-A test-only control fixture: names ONLY the seams the Learning composition may use, so the rule must not report it.
 */
final class AllowedSeamsBiteFixture {

  private MigratedBaselinePreparationQuery baseline;
  private TopicConceptMappingLookup lookup;
  private MaterializationEligibilityQuery eligibility;

  private AllowedSeamsBiteFixture() {}
}
