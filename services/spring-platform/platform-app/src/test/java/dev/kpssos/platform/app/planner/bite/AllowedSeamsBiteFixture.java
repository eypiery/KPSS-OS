package dev.kpssos.platform.app.planner.bite;

import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.curriculum.CurriculumIdentity;
import dev.kpssos.platform.curriculum.learningmap.LearningMapAssembly;
import dev.kpssos.platform.curriculum.learningmap.LegacyTopicReferenceResolver;
import dev.kpssos.platform.preparation.BaselineTarget;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery;

/**
 * W8-A test-only control fixture: names ONLY the seams the Planner composition may use (T8 / T9 / the eligibility query),
 * so the rule must not report it.
 */
final class AllowedSeamsBiteFixture {

  private MigratedBaselinePreparationQuery baseline;
  private BaselineTarget target;
  private MaterializationEligibilityQuery eligibility;
  private LegacyTopicReferenceResolver resolver;
  private Class<?> assembly = LearningMapAssembly.class;
  private Class<?> identity = CurriculumIdentity.class;

  private AllowedSeamsBiteFixture() {}
}
