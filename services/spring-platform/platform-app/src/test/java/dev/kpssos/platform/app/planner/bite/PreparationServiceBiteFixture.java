package dev.kpssos.platform.app.planner.bite;

import dev.kpssos.platform.preparation.PreparationService;

/**
 * W8-A test-only bite fixture (never main code): an {@code app.planner} class that names {@code PreparationService}, which
 * predicate (1) of {@code planner_composition_reaches_other_contexts_only_through_their_seams} forbids. Evaluated only by
 * {@code PlannerCompositionSeamBiteTest}; every {@code @AnalyzeClasses} rule excludes test classes.
 */
final class PreparationServiceBiteFixture {

  private PreparationService forbidden;

  private PreparationServiceBiteFixture() {}
}
