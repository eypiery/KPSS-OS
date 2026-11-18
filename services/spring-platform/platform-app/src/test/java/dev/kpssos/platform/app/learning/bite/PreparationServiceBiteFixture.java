package dev.kpssos.platform.app.learning.bite;

import dev.kpssos.platform.preparation.PreparationService;

/**
 * W7-A test-only bite fixture (never main code): an {@code app.learning} class that names {@code PreparationService},
 * which predicate (1) of {@code learning_composition_reaches_other_contexts_only_through_their_seams} forbids. Evaluated
 * only by {@code LearningCompositionSeamBiteTest}; every {@code @AnalyzeClasses} rule excludes test classes.
 */
final class PreparationServiceBiteFixture {

  private PreparationService forbidden;

  private PreparationServiceBiteFixture() {}
}
